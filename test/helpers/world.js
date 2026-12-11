// -----------------------------------------------------------------------------
// A complete test world: the SDK's fake Gladys and a fake iZone bridge served
// over real HTTP on 127.0.0.1, with the integration wired on top through
// registerHandlers. No timer runs unless asked: the tests read the bridge with
// `world.hub.refresh()`.
// -----------------------------------------------------------------------------

import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { registerHandlers } from '../../src/app.js';
import { systemIds, zoneIds } from '../../src/devices.js';
import { FakeBridge, FIXTURE_NAMES } from './fakeBridge.js';

// The integration logs the bridge it finds; keep the test output readable.
process.env.LOG_LEVEL ??= 'silent';

// Fast: a bridge that does not answer fails at once.
export const FAST_CLIENT = { timeoutMs: 500, busyRetryMs: 20 };

/** A settable clock. */
export function createClock(start = Date.UTC(2026, 0, 15, 12)) {
  let now = start;
  const clock = () => now;
  clock.advance = (ms) => {
    now += ms;
  };
  return clock;
}

/** The raw result of a mediated scan, as the core hands it. */
export const scanReply = (text, sourceIp = '127.0.0.1') => ({
  source_ip: sourceIp,
  source_port: 12107,
  payload_base64: Buffer.from(text, 'latin1').toString('base64'),
});

/**
 * @param {object} [options]
 * @param {string} [options.fixture] fake bridge fixture (v1-eight-zones, v2-three-zones)
 * @param {FakeBridge|null} [options.bridge] a started fake bridge (null: none)
 * @param {object} [options.config] raw integration config (host defaults to the fake bridge)
 * @param {object} [options.scanResults] raw scan results of the fake Gladys
 */
export async function createWorld({
  fixture = 'v1-eight-zones',
  bridge,
  config = {},
  created = [],
  connect = true,
  timings = {},
  timers = false,
  clock = createClock(),
  scanResults = {},
} = {}) {
  const fake = bridge === undefined ? await new FakeBridge(fixture).start() : bridge;
  const gladys = createFakeGladys({
    config: { language: 'en', allow_control: true, host: fake ? fake.address : '', ...config },
    devices: created,
    scanResults,
  });
  const app = registerHandlers(gladys, {
    timers,
    timings,
    clientTimings: FAST_CLIENT,
    now: clock,
    bridgePort: fake?.port ?? 80,
  });
  const world = { gladys, fake: gladys.fake, app, hub: app.hub, bridge: fake, clock };
  world.close = async () => {
    await app.stop();
    await fake?.stop();
  };
  if (connect) {
    await gladys.connect();
    await app.ready;
    await app.hub.idle();
  }
  world.system = () => systemIds(gladys, fake.id);
  world.zone = (index) => zoneIds(gladys, fake.id, index);
  world.device = (externalId) =>
    world.fake.discoveredDevices.find((device) => device.external_id === externalId);
  world.state = (featureId) => world.fake.lastState(featureId);
  return world;
}

/** Add every discovered device in Gladys, as the user would. */
export async function createAll(world) {
  for (const device of world.fake.discoveredDevices) {
    await world.fake.deviceCreated(device);
  }
  await world.hub.idle();
}

/** A world whose devices are created, closed at the end of the test. */
export async function createdWorld(t, options) {
  const world = await createWorld(options);
  t.after(() => world.close());
  await createAll(world);
  return world;
}

export { FakeBridge, FIXTURE_NAMES };
