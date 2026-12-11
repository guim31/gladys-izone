// -----------------------------------------------------------------------------
// The iZone system of the configuration: discovery, reads by the hub's own
// timer, devices, states, alerts, commands.
//
// - The bridge is the address of the configuration, or the one found by the
//   UDP search (through the Gladys core, src/izone/discovery.js) when the
//   address is left empty; a bridge found that way is searched again when it
//   stops answering (its address may have changed).
// - The whole system is read at the configured interval by a timer here
//   (Gladys#3198: a device created without should_poll is never polled); the
//   fallback onPoll of src/app.js skips a read less than half a period old.
// - Alerts (filter, fault of the unit, bridge not answering) are kept as a
//   set: a new one fires the `alert_raised` trigger once, and the system
//   device shows them all.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { FAN_SPEEDS_BY_TYPE, IZoneClient, IZoneRefused, IZoneUnreachable } from './izone/client.js';
import { DISCOVERY_PORT, DISCOVERY_REQUEST, bridgesFrom } from './izone/discovery.js';
import {
  SETPOINT_STEP,
  SYSTEM_KEYS,
  ZONE_KEYS,
  buildSystemDevice,
  buildZoneDevice,
  controlOwner,
  fanOfValue,
  fanSpeedsOf,
  modeOfValue,
  setpointRange,
  systemIds,
  systemLabel,
  systemStates,
  zoneIds,
  zoneLabel,
  zoneModesOf,
  zoneStates,
} from './devices.js';
import { ProblemLog } from './problems.js';
import {
  ActionFailure,
  CONNECTION_TEXT,
  ERRORS,
  alertText,
  alertsSummary,
  outOfRange,
  zoneControlled,
} from './texts.js';

const logger = createLogger({ name: 'izone' });

export const TRIGGERS = { ALERT: 'alert_raised' };
export const WIDGET_KEY = 'overview';

const DEFAULT_TIMINGS = {
  // Consecutive failed reads before the bridge is said gone.
  offlineAfter: 3,
  // An unchanged value is sent again this often ("no recent value" otherwise).
  heartbeatMs: 6 * 3600_000,
  // A command of a device feature must be done within this time: Gladys
  // waits 5 s for its answer (COMMAND_TIMEOUT_MS).
  commandBudgetMs: 4000,
  // The bridge is read again this long after a command, to show what it applied.
  confirmMs: 3000,
  // A bridge found by the search, and no longer answering, is searched again
  // at most this often (the core allows one search per 10 s).
  rescanMs: 5 * 60_000,
  // How long the core listens to the answers of the search.
  scanSeconds: 5,
};

/** The alerts of a system, with a stable key each. */
export function alertsOf(system) {
  const alerts = [];
  if (/filter/i.test(system.warnings)) {
    alerts.push({ key: 'filter', kind: 'filter' });
  }
  const code = system.acError.trim();
  if (code && !/^(ok|none)$/i.test(code)) {
    alerts.push({ key: `ac_error:${code}`, kind: 'ac_error', code });
  }
  return alerts;
}

/** A setpoint on the 0.5 °C grid of the bridge, or NaN. */
const onGrid = (value) => Math.round(Number(value) / SETPOINT_STEP) * SETPOINT_STEP;

export class IZoneHub {
  /**
   * @param {object} options
   * @param {object} options.gladys GladysIntegration (or the SDK's fake)
   * @param {boolean} [options.timers] run the read timer (off in most tests)
   * @param {object} [options.timings] overrides of DEFAULT_TIMINGS
   * @param {object} [options.clientTimings] overrides of the client's timings
   * @param {() => number} [options.now] clock
   * @param {number} [options.bridgePort] HTTP port of a bridge found by the search (tests)
   */
  constructor({ gladys, timers = true, timings = {}, clientTimings = {}, now, bridgePort = 80 }) {
    this.gladys = gladys;
    this.bridgePort = bridgePort;
    this.timers = timers;
    this.timings = { ...DEFAULT_TIMINGS, ...timings };
    this.clientTimings = clientTimings;
    this.now = now ?? (() => Date.now());
    this.config = null;
    this.client = null;
    /** The address read: the configured one, or the one found by the search. */
    this.host = null;
    this.searched = false;
    this.lastScanAt = null;
    this.scanning = null;
    /** { api, system, zones }, the last read (src/izone/client.js). */
    this.data = null;
    this.reachable = null;
    this.failures = 0;
    this.lastReadAt = 0;
    this.lastReadOk = false;
    /** @type {Map<string, object>} active alerts, by key */
    this.alerts = new Map();
    this.alertsKnown = false;
    this.published = null;
    this.reading = null;
    this.timer = null;
    this.confirmTimer = null;
    this.pending = new Set();
    this.problems = new ProblemLog(logger);
    this.lastConnection = null;
    /** Commands sent so far: a read that overlaps one is not trusted. */
    this.commandCount = 0;
  }

  // --- Lifecycle ---------------------------------------------------------------

  async start(config) {
    this.applyConfig(config);
    if (config.invalidHost) {
      logger.warn('The address of the bridge in the configuration is not valid');
    }
    logger.info(
      `iZone bridge ${config.host ?? '(searched on the network)'}, read every ${
        config.pollSeconds
      } s, control ${config.allowControl ? 'allowed' : 'off'}`,
    );
    if (!config.host && !config.invalidHost) {
      await this.search();
    }
    await this.updateConnection();
    this.startTimer();
    this.track(this.refresh());
  }

  /** Points the client at `host` (null: none). Nothing of another bridge carries over. */
  useHost(host) {
    if (host === this.host && (this.client || !host)) {
      return;
    }
    this.host = host;
    this.client = host ? new IZoneClient({ host, timings: this.clientTimings }) : null;
    // `reachable` stays: "connected" only once the new address answers, and
    // an outage alert of the previous one ends on that answer.
    this.failures = 0;
    this.lastReadAt = 0;
  }

  applyConfig(config) {
    const previous = this.config;
    this.config = config;
    if (config.host) {
      this.useHost(config.host);
    } else if (previous && previous.host !== config.host) {
      // The address was removed: search again.
      this.useHost(null);
      this.searched = false;
    } else if (config.invalidHost) {
      this.useHost(null);
    }
    return previous;
  }

  /** New configuration, or Gladys came back (it may have lost devices and states). */
  async reconfigure(config) {
    const previous = this.applyConfig(config);
    if (previous?.pollSeconds !== config.pollSeconds) {
      this.startTimer();
    }
    if (!config.host && !config.invalidHost && !this.client) {
      await this.search();
    }
    this.gladys.forgetPublishedStates();
    this.published = null;
    // Gladys keeps the connection status in memory only: send it again.
    this.lastConnection = null;
    await this.updateConnection();
    if (this.reading) {
      await this.reading;
    }
    await this.refresh();
  }

  async stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.confirmTimer) {
      clearTimeout(this.confirmTimer);
      this.confirmTimer = null;
    }
    await this.idle();
  }

  /** Resolves once the background work started so far is over. */
  async idle() {
    while (this.pending.size > 0) {
      await Promise.allSettled([...this.pending]);
    }
  }

  track(promise) {
    const tracked = Promise.resolve(promise)
      .catch((err) => logger.error('Unexpected error', err))
      .finally(() => this.pending.delete(tracked));
    this.pending.add(tracked);
    return tracked;
  }

  startTimer() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (!this.timers) {
      return;
    }
    this.timer = setInterval(
      () => this.track(this.refresh({ skipRecent: true })),
      this.config.pollSeconds * 1000,
    );
    this.timer.unref?.();
  }

  // --- Discovery -----------------------------------------------------------------

  /** Whether the bridge comes from the search (no address in the configuration). */
  get automatic() {
    return !this.config.host && !this.config.invalidHost;
  }

  /**
   * The UDP search, through the Gladys core. Keeps the bridge already known
   * when it answers, else the first one. Returns the bridges found.
   */
  search() {
    if (this.scanning) {
      return this.scanning;
    }
    this.scanning = this.scan().finally(() => {
      this.scanning = null;
    });
    return this.scanning;
  }

  async scan() {
    this.lastScanAt = this.now();
    this.searched = true;
    let bridges;
    try {
      const replies = await this.gladys.scanNetwork('udp-active-broadcast', {
        port: DISCOVERY_PORT,
        payload: DISCOVERY_REQUEST,
        timeoutSeconds: this.timings.scanSeconds,
      });
      bridges = bridgesFrom(replies);
      this.problems.recover('scan', 'The search for iZone bridges works again');
    } catch (err) {
      this.problems.fail(
        'scan',
        `The search for iZone bridges through Gladys failed (${err.message}): enter the address of the bridge`,
      );
      return [];
    }
    if (!this.automatic) {
      return bridges;
    }
    const known = this.data?.system.uid;
    const chosen = bridges.find((bridge) => bridge.uid === known) ?? bridges[0];
    if (!chosen) {
      this.problems.fail('found', 'No iZone bridge answered the search', 'info');
      return bridges;
    }
    this.problems.recover('found', 'An iZone bridge answers the search again');
    const host = this.bridgePort === 80 ? chosen.host : `${chosen.host}:${this.bridgePort}`;
    if (host !== this.host) {
      logger.info(
        `Search: iZone bridge ${chosen.uid} at ${chosen.host}${
          bridges.length > 1
            ? ` (also found: ${bridges
                .slice(1)
                .map((b) => b.uid)
                .join(', ')})`
            : ''
        }`,
      );
      this.useHost(host);
    }
    return bridges;
  }

  // --- Devices -----------------------------------------------------------------

  fanSpeeds() {
    return this.data ? fanSpeedsOf(this.data.system, FAN_SPEEDS_BY_TYPE) : [];
  }

  devices() {
    if (!this.data) {
      return [];
    }
    const options = {
      language: this.config.language,
      host: this.automatic ? null : this.host,
      fanSpeeds: this.fanSpeeds(),
    };
    return [
      buildSystemDevice(this.gladys, this.data, options),
      ...this.data.zones.map((zone) => buildZoneDevice(this.gladys, this.data, zone, options)),
    ];
  }

  /** Publishes the devices when their structure changed (or `force`). */
  async publishDevices({ force = false } = {}) {
    const devices = this.devices();
    const signature = JSON.stringify(devices);
    if (!force && signature === this.published) {
      return;
    }
    try {
      await this.gladys.publishDiscoveredDevices(devices);
      this.published = signature;
    } catch (err) {
      logger.warn(`Gladys refused the discovered devices: ${err.message}`);
    }
  }

  /** { kind: 'system' } or { kind: 'zone', zone } for a device external id, or null. */
  resolve(externalId) {
    if (!this.data || typeof externalId !== 'string') {
      return null;
    }
    const { uid } = this.data.system;
    if (systemIds(this.gladys, uid).device === externalId) {
      return { kind: 'system' };
    }
    const zone = this.data.zones.find(
      (candidate) => zoneIds(this.gladys, uid, candidate.index).device === externalId,
    );
    return zone ? { kind: 'zone', zone } : null;
  }

  createdDevice(externalId) {
    return (this.gladys.devices ?? []).find((device) => device.external_id === externalId) ?? null;
  }

  /** The name the user gave in Gladys, else the zone name. */
  zoneName(zone) {
    const created = this.createdDevice(
      zoneIds(this.gladys, this.data.system.uid, zone.index).device,
    );
    return created?.name || zoneLabel(zone);
  }

  systemName() {
    if (!this.data) {
      return null;
    }
    const { system } = this.data;
    return (
      this.createdDevice(systemIds(this.gladys, system.uid).device)?.name || systemLabel(system)
    );
  }

  // --- Reads -------------------------------------------------------------------

  /** Reads the system and publishes what changed. Never throws; true on success. */
  refresh({ skipRecent = false } = {}) {
    if (this.reading) {
      return this.reading;
    }
    if (!this.client) {
      if (this.automatic && this.now() - (this.lastScanAt ?? -Infinity) >= this.timings.rescanMs) {
        this.track(this.search().then(() => this.updateConnection()));
      }
      return Promise.resolve(false);
    }
    if (skipRecent && this.now() - this.lastReadAt < (this.config.pollSeconds * 1000) / 2) {
      return Promise.resolve(this.lastReadOk);
    }
    this.reading = this.read().finally(() => {
      this.reading = null;
    });
    return this.reading;
  }

  async read() {
    const client = this.client;
    const commands = this.commandCount;
    this.lastReadAt = this.now();
    let data;
    try {
      data = await client.readAll();
    } catch (err) {
      if (client === this.client) {
        await this.failed(err);
      }
      return false;
    }
    if (client !== this.client) {
      // The address changed during the read.
      return false;
    }
    this.lastReadOk = true;
    if (this.data && commands !== this.commandCount) {
      // A command went through during the read (one request at a time, the
      // command between two of them): what was read before it is stale. The
      // read that follows each command (confirmLater) gives the truth.
      await this.reachableAgain();
      return true;
    }
    const before = this.data;
    if (!before || before.system.uid !== data.system.uid) {
      if (before) {
        this.alerts.clear();
        this.alertsKnown = false;
      }
      logger.info(
        `Found the iZone bridge ${data.system.uid} at ${this.host}: ${data.zones.length} zone(s), API ${data.api}`,
      );
    }
    this.data = data;
    await this.reachableAgain();
    await this.publishDevices();
    this.updateAlerts(alertsOf(data.system));
    await this.publishStates();
    await this.updateConnection();
    return true;
  }

  async reachableAgain() {
    this.failures = 0;
    if (this.reachable === false) {
      logger.info(`The iZone bridge answers again at ${this.host}`);
      this.requestWidgetRefresh();
    }
    this.alerts.delete('unreachable');
    this.reachable = true;
  }

  async failed(err) {
    this.lastReadOk = false;
    this.failures += 1;
    logger.debug(`iZone bridge at ${this.host}: ${err.message}`);
    const neverSeen = this.reachable === null && !this.data;
    if (this.reachable !== false && (neverSeen || this.failures >= this.timings.offlineAfter)) {
      if (neverSeen) {
        logger.warn(`No iZone bridge answers at ${this.host}: ${err.message}`);
      } else {
        logger.info(`The iZone bridge no longer answers at ${this.host}: ${err.message}`);
      }
      this.reachable = false;
      if (this.data) {
        this.raise({ key: 'unreachable', kind: 'unreachable', host: this.host });
        await this.publishStates();
      }
      this.requestWidgetRefresh();
    }
    await this.updateConnection();
    if (
      this.reachable === false &&
      this.automatic &&
      this.now() - (this.lastScanAt ?? -Infinity) >= this.timings.rescanMs
    ) {
      // The address of a bridge found by the search may have changed (DHCP).
      this.track(this.search());
    }
  }

  async updateConnection() {
    let status;
    if (this.config.invalidHost) {
      status = { connected: false, message: CONNECTION_TEXT.invalidHost };
    } else if (!this.client) {
      status = { connected: false, message: CONNECTION_TEXT.notFound };
    } else if (this.reachable === false) {
      status = { connected: false, message: CONNECTION_TEXT.noAnswer };
    } else {
      status = { connected: true };
    }
    const key = JSON.stringify(status);
    if (key === this.lastConnection) {
      return;
    }
    try {
      await this.gladys.setConnectionStatus(status.connected, status.message);
      this.lastConnection = key;
    } catch (err) {
      logger.debug(`Cannot set the connection status: ${err.message}`);
    }
  }

  // --- Alerts ------------------------------------------------------------------

  /** The alerts read from the system replace the previous ones (the bridge one stays). */
  updateAlerts(read) {
    const known = this.alertsKnown;
    const keys = new Set(read.map((alert) => alert.key));
    for (const key of [...this.alerts.keys()]) {
      if (key !== 'unreachable' && !keys.has(key)) {
        logger.info(`Alert over: ${alertText(this.alerts.get(key), 'en')}`);
        this.alerts.delete(key);
        this.requestWidgetRefresh();
      }
    }
    for (const alert of read) {
      if (this.alerts.has(alert.key)) {
        continue;
      }
      if (known) {
        this.raise(alert);
      } else {
        // Alerts already there when the integration starts: shown, not fired.
        this.alerts.set(alert.key, alert);
        logger.info(`Alert: ${alertText(alert, 'en')}`);
      }
    }
    this.alertsKnown = true;
  }

  raise(alert) {
    if (this.alerts.has(alert.key)) {
      return;
    }
    this.alerts.set(alert.key, alert);
    logger.info(`Alert: ${alertText(alert, 'en')}`);
    this.requestWidgetRefresh();
    if (!this.data) {
      return;
    }
    this.track(
      this.gladys
        .publishSceneEvent(TRIGGERS.ALERT, {
          device: systemIds(this.gladys, this.data.system.uid).device,
          kind: alert.kind,
          code: alert.code ?? '',
          message: alertText(alert, this.config.language),
        })
        .catch((err) => logger.warn(`Scene trigger ${TRIGGERS.ALERT} not sent: ${err.message}`)),
    );
  }

  activeAlerts() {
    return [...this.alerts.values()];
  }

  // --- States ------------------------------------------------------------------

  /** Publishes the states of the created devices that changed. */
  async publishStates() {
    if (!this.data) {
      return;
    }
    const created = new Set(
      (this.gladys.devices ?? []).flatMap((device) =>
        (device.features ?? []).map((feature) => feature.external_id),
      ),
    );
    const ids = systemIds(this.gladys, this.data.system.uid);
    const states = [
      {
        // A text/text feature takes `text`, never empty (Gladys ignores it otherwise).
        device_feature_external_id: ids.feature(SYSTEM_KEYS.ALERTS),
        text: alertsSummary(this.activeAlerts(), this.config.language),
      },
    ];
    if (this.reachable !== false) {
      states.push(...systemStates(this.gladys, this.data));
      for (const zone of this.data.zones) {
        states.push(...zoneStates(this.gladys, this.data, zone));
      }
    }
    const wanted = states.filter((item) => created.has(item.device_feature_external_id));
    if (wanted.length === 0) {
      return;
    }
    try {
      const result = await this.gladys.publishChangedStates(wanted, {
        heartbeat: this.timings.heartbeatMs,
      });
      this.problems.recover('publish', 'Gladys takes the iZone updates again');
      if (result?.count > 0) {
        this.requestWidgetRefresh();
      }
    } catch (err) {
      this.problems.fail('publish', `Gladys does not take the iZone updates: ${err.message}`);
    }
  }

  async onDeviceCreated(device) {
    if (typeof device?.external_id === 'string') {
      // Everything again, for the features Gladys did not have.
      this.gladys.forgetPublishedStates(device.external_id);
    }
    await this.publishStates();
    this.requestWidgetRefresh();
  }

  requestWidgetRefresh() {
    try {
      this.gladys.requestWidgetRefresh(WIDGET_KEY);
    } catch (err) {
      logger.debug(`Widget refresh not sent: ${err.message}`);
    }
  }

  // --- Commands ----------------------------------------------------------------

  assertControl() {
    if (!this.config.allowControl) {
      throw new ActionFailure(ERRORS.controlDisabled);
    }
  }

  assertReadable() {
    if (!this.data || !this.client) {
      throw new ActionFailure(ERRORS.noBridge);
    }
    if (this.reachable === false) {
      throw new ActionFailure(ERRORS.unreachable);
    }
  }

  /** Reads the system now: a scene action is built on fresh values. */
  async freshData() {
    if (!this.client) {
      throw new ActionFailure(ERRORS.noBridge);
    }
    if (!(await this.refresh())) {
      throw new ActionFailure(this.data ? ERRORS.unreachable : ERRORS.noBridge);
    }
    return this.data;
  }

  /** Runs one command of the client; its failures become messages for the user. */
  async send(what, fn) {
    this.commandCount += 1;
    try {
      await fn({ budgetMs: this.timings.commandBudgetMs });
    } catch (err) {
      if (err instanceof IZoneRefused) {
        logger.warn(`${what}: refused by the bridge (${err.message})`);
        throw new ActionFailure(ERRORS.refused);
      }
      logger.warn(`${what}: command lost (${err.message})`);
      if (!(err instanceof IZoneUnreachable)) {
        logger.debug(err.stack);
      }
      throw new ActionFailure(ERRORS.unreachable);
    }
  }

  /** onSetValue: a feature of the system or of a zone changed in Gladys. */
  async setValue(device, feature, value) {
    const target = this.resolve(device?.external_id);
    try {
      this.assertControl();
      this.assertReadable();
      if (!target) {
        throw new ActionFailure(ERRORS.unknownDevice);
      }
      const key = String(feature?.external_id ?? '')
        .split(':')
        .pop();
      if (target.kind === 'system') {
        await this.setSystemValue(key, value);
      } else {
        await this.setZoneValue(target.zone, key, value);
      }
      // Not awaited: the answer to Gladys must not wait for the publication.
      this.track(this.publishStates());
      this.confirmLater();
    } catch (err) {
      // Put the real value back on the screen of the user.
      if (target) {
        this.gladys.forgetPublishedStates(device.external_id);
        await this.publishStates();
      }
      throw err;
    }
  }

  async setSystemValue(key, value) {
    const { system, zones } = this.data;
    const number = Number(value);
    if (key === SYSTEM_KEYS.POWER) {
      await this.setPower(number === 1, { publish: false });
    } else if (key === SYSTEM_KEYS.MODE) {
      const mode = modeOfValue(number);
      if (!mode) {
        throw new ActionFailure(ERRORS.invalidValue);
      }
      await this.send(`Mode ${mode}`, (options) => this.client.setMode(mode, options));
      this.data.system.mode = mode;
      logger.info(`Mode set to ${mode}`);
    } else if (key === SYSTEM_KEYS.FAN) {
      const fan = fanOfValue(number);
      if (!fan) {
        throw new ActionFailure(ERRORS.invalidValue);
      }
      if (!this.fanSpeeds().includes(fan)) {
        throw new ActionFailure(ERRORS.fanNotSupported);
      }
      await this.send(`Fan ${fan}`, (options) => this.client.setFan(fan, options));
      this.data.system.fan = fan;
      logger.info(`Fan set to ${fan}`);
    } else if (key === SYSTEM_KEYS.TARGET) {
      const owner = controlOwner(system, zones);
      if (owner !== 'unit') {
        // A late write must not land on the wrong zone (Home Assistant does the same).
        throw new ActionFailure(zoneControlled(owner ? this.zoneName(owner) : '?'));
      }
      const setpoint = this.checkSetpoint(number);
      await this.send('Unit setpoint', (options) => this.client.setUnitSetpoint(setpoint, options));
      this.data.system.setpoint = setpoint;
      logger.info(`Unit setpoint set to ${setpoint} °C`);
    } else {
      throw new ActionFailure(ERRORS.invalidValue);
    }
  }

  checkSetpoint(requested) {
    const range = setpointRange(this.data.system);
    const value = onGrid(requested);
    if (!Number.isFinite(value) || value < range.min || value > range.max) {
      throw new ActionFailure(outOfRange(range.min, range.max));
    }
    return value;
  }

  async setZoneValue(zone, key, value) {
    if (key === ZONE_KEYS.MODE) {
      await this.setZoneMode(zone, String(value));
      logger.info(`${zoneLabel(zone)}: mode set to ${zone.mode}`);
    } else if (key === ZONE_KEYS.TARGET) {
      if (zone.type !== 'auto') {
        throw new ActionFailure(ERRORS.noTemperatureControl);
      }
      const setpoint = this.checkSetpoint(Number(value));
      await this.send(zoneLabel(zone), (options) =>
        this.client.setZoneSetpoint(zone.index, setpoint, options),
      );
      const current = this.currentZone(zone);
      current.setpoint = setpoint;
      if (this.client.api === 'v1') {
        // A V1 setpoint also selects the temperature control.
        current.mode = 'auto';
      }
      logger.info(`${zoneLabel(zone)}: setpoint set to ${setpoint} °C`);
    } else {
      throw new ActionFailure(ERRORS.invalidValue);
    }
  }

  async setZoneMode(zone, mode) {
    if (!zoneModesOf(zone).includes(mode)) {
      throw new ActionFailure(mode === 'auto' ? ERRORS.noTemperatureControl : ERRORS.invalidValue);
    }
    // V1 selects "auto" by sending the setpoint: the current one, else the middle.
    const setpoint = zone.setpoint > 0 ? onGrid(zone.setpoint) : 22;
    await this.send(zoneLabel(zone), (options) =>
      this.client.setZoneMode(zone.index, mode, setpoint, options),
    );
    this.currentZone(zone).mode = mode;
  }

  /** The zone in the last read (a read may have replaced the data during a command). */
  currentZone(zone) {
    return this.data.zones.find((candidate) => candidate.index === zone.index) ?? zone;
  }

  /** On or off (device feature, widget). */
  async setPower(on, { publish = true } = {}) {
    this.assertControl();
    this.assertReadable();
    await this.send(on ? 'Power on' : 'Power off', (options) => this.client.setPower(on, options));
    this.data.system.on = on;
    logger.info(`Air conditioning turned ${on ? 'on' : 'off'}`);
    if (publish) {
      await this.publishStates();
      this.requestWidgetRefresh();
      this.confirmLater();
    }
  }

  /** Reads the bridge again a moment after a command: what it really applied. */
  confirmLater() {
    if (!this.timers) {
      return;
    }
    clearTimeout(this.confirmTimer);
    this.confirmTimer = setTimeout(() => {
      this.confirmTimer = null;
      this.track(this.refresh());
    }, this.timings.confirmMs);
    this.confirmTimer.unref?.();
  }

  /**
   * Scene action / widget: every zone in one mode. "auto" leaves the zones
   * without temperature control as they are. Returns the zones concerned.
   */
  async setAllZones(mode) {
    this.assertControl();
    if (!['open', 'close', 'auto'].includes(mode)) {
      throw new ActionFailure(ERRORS.invalidValue);
    }
    const data = await this.freshData();
    let count = 0;
    try {
      for (const zone of data.zones) {
        if (!zoneModesOf(zone).includes(mode)) {
          continue;
        }
        if (zone.mode !== mode) {
          await this.setZoneMode(zone, mode);
        }
        count += 1;
      }
    } finally {
      // The zones already switched, even when a later one failed.
      await this.publishStates();
      this.requestWidgetRefresh();
      this.confirmLater();
    }
    logger.info(`Every zone set to ${mode} (${count})`);
    return count;
  }

  // --- Check -------------------------------------------------------------------

  /** Reads the bridge now (searching it first if needed); the report of "Check the connection". */
  async check() {
    if (this.automatic && (!this.client || this.reachable === false)) {
      await this.search();
    }
    const reachable = this.client ? await this.refresh() : false;
    return {
      host: this.host,
      invalidHost: this.config.invalidHost,
      reachable,
      name: this.systemName(),
      zones: this.data?.zones.length ?? 0,
      api: this.client?.api ?? null,
      alerts: this.activeAlerts(),
      allowControl: this.config.allowControl,
    };
  }
}
