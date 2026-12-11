// -----------------------------------------------------------------------------
// Registers every SDK handler on a GladysIntegration (or the SDK's fake) and
// returns the hub, so index.js stays a few lines and the tests drive the very
// same wiring.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { normalizeConfig } from './config.js';
import { IZoneHub } from './hub.js';
import { SCENE_ACTIONS } from './scenes.js';
import { ActionFailure, INIT_FAILED, checkMessage } from './texts.js';
import { WIDGETS } from './widgets.js';

const logger = createLogger({ name: 'izone-app' });

/**
 * @param {object} gladys GladysIntegration instance
 * @param {object} [options] test seams: timers, timings, clientTimings, now
 */
export function registerHandlers(gladys, options = {}) {
  const hub = new IZoneHub({
    gladys,
    timers: options.timers ?? true,
    timings: options.timings,
    clientTimings: options.clientTimings,
    now: options.now,
    bridgePort: options.bridgePort,
  });

  // Resolved once the hub has started; every handler waits for it, so a
  // command arriving during the first read is not lost.
  let resolveReady;
  const ready = new Promise((resolve) => {
    resolveReady = resolve;
  });
  let started = false;
  const whenReady =
    (fn) =>
    async (...args) => {
      await ready;
      return fn(...args);
    };

  gladys.on('connected', async () => {
    try {
      const config = normalizeConfig(await gladys.getConfig());
      if (started) {
        // A reconnection (Gladys restarted): re-sync what Gladys may have lost.
        await hub.reconfigure(config);
        return;
      }
      started = true;
      await hub.start(config);
    } catch (err) {
      logger.error('Initialization failed', err);
      await gladys.setConnectionStatus(false, INIT_FAILED).catch(() => {});
    } finally {
      resolveReady();
    }
  });

  gladys.onScanRequest(
    whenReady(async () => {
      if (hub.automatic) {
        await hub.search();
      }
      await hub.refresh();
      await hub.updateConnection();
      await hub.publishDevices({ force: true });
    }),
  );

  gladys.onSetValue(whenReady((device, feature, value) => hub.setValue(device, feature, value)));

  // The devices are published with should_poll: false (read by the hub's own
  // timer, see Gladys#3198); this only serves a Gladys that would poll anyway.
  gladys.onPoll(
    whenReady(async () => {
      await hub.refresh({ skipRecent: true });
    }),
  );

  gladys.onDeviceCreated(whenReady((device) => hub.onDeviceCreated(device)));
  // The widget shows the names given in Gladys.
  gladys.onDeviceUpdated(whenReady(async () => hub.requestWidgetRefresh()));
  gladys.onDeviceDeleted(whenReady(async () => hub.requestWidgetRefresh()));

  gladys.onConfigUpdated(
    whenReady(async (newConfig) => {
      await hub.reconfigure(normalizeConfig(newConfig));
      hub.requestWidgetRefresh();
    }),
  );

  gladys.onAction(
    'check',
    whenReady(async () => {
      const summary = await hub.check();
      const report = checkMessage(summary);
      if (!summary.reachable) {
        throw new ActionFailure(report);
      }
      return report;
    }),
  );

  for (const [key, handler] of Object.entries(SCENE_ACTIONS)) {
    gladys.onSceneAction(
      key,
      whenReady((fields) => handler(hub, { fields })),
    );
  }

  for (const [key, widget] of Object.entries(WIDGETS)) {
    gladys.onWidgetGet(
      key,
      whenReady((request) => widget.get(hub, request)),
    );
    gladys.onWidgetAction(
      key,
      whenReady((actionKey, params, context = {}) =>
        widget.action(hub, { actionKey, params, ...context }),
      ),
    );
  }

  return {
    hub,
    ready,
    stop: () => hub.stop(),
  };
}
