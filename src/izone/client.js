// -----------------------------------------------------------------------------
// Client of the local HTTP API of an iZone bridge (the "CB", Controls-Bridge),
// the one the iZone app and the Home Assistant integration (python-izone) use.
// No authentication. Two generations of the API:
//
// - V1 (iZone Ethernet Interface, AC-DOC-1401-11):
//     GET  /SystemSettings, /Zones1_4, /Zones5_8, /Zones9_12, /Zones13_14
//     POST /SystemON {"SystemON":"on"}, /SystemMODE, /SystemFAN ("medium",
//          while the reads say "med"), /UnitSetpoint {"UnitSetpoint":"23.5"},
//          /ZoneCommand {"ZoneCommand":{"ZoneNo":"1".."14","Command":…}}
//          where Command is "open", "close" or a setpoint (which selects the
//          temperature control: the "auto" mode of the zone).
// - V2 (vendor header iZone_JSON_datastrings.h; some recent bridges speak
//   nothing else):
//     POST /iZoneRequestV2 {"iZoneV2Request":{"Type":1|2,"No":n,"No1":0}}
//          Type 1 the system, Type 2 the zone of index n;
//     POST /iZoneCommandV2 {"SysOn":1}, {"SysMode":n}, {"SysFan":n},
//          {"SysSetpoint":2350}, {"ZoneMode":{"Index":i,"Mode":n}},
//          {"ZoneSetpoint":{"Index":i,"Setpoint":2250}}
//     Enums instead of words, temperatures in hundredths of a degree.
//
// The habits of the bridge, as python-izone found them on real units:
//   - an answer may end with "{OK}" after the JSON; an error is "{ERROR…}";
//   - depending on the firmware, a V2 request is only understood with, or
//     only without, "Content-Type: application/json": try both, keep the one
//     that works;
//   - some bridges answer {ERROR} for a few seconds while applying an earlier
//     command: retry every 0.5 s;
//   - some read the request in one go: headers and body leave in one write
//     (node:http does so for a body given to end());
//   - concurrent requests queue on the bridge: one at a time here.
//
// Everything is turned into one model (see `parseSystemV1` and `parseZoneV1`),
// whatever the API: the rest of the integration never sees the wire format.
// -----------------------------------------------------------------------------

import http from 'node:http';

export const DEFAULT_TIMINGS = {
  // A read of the bridge (one request).
  timeoutMs: 8000,
  // Gap between two tries of a V2 command the bridge refused ({ERROR}).
  busyRetryMs: 500,
};

export class IZoneUnreachable extends Error {}
export class IZoneInvalidResponse extends Error {}
/** The bridge answered, and refused the command ({ERROR} or HTTP 4xx). */
export class IZoneRefused extends Error {}

export const SYSTEM_MODES = ['cool', 'heat', 'vent', 'dry', 'auto'];
export const FAN_SPEEDS = ['low', 'med', 'high', 'top', 'auto'];
export const ZONE_TYPES = ['opcl', 'const', 'auto'];
export const ZONE_MODES = ['open', 'close', 'auto'];

// V2 enums (ASH SysMode_e, SysFan_e, ZoneType_e, ZoneMode_e, ReturnAirSensor_e).
const V2_MODE = { 1: 'cool', 2: 'heat', 3: 'vent', 4: 'dry', 5: 'auto' };
const V2_FAN = { 1: 'low', 2: 'med', 3: 'high', 4: 'auto', 5: 'top' };
const V2_ZONE_TYPE = { 1: 'opcl', 2: 'const', 3: 'auto' };
const V2_ZONE_MODE = { 1: 'open', 2: 'close', 3: 'auto' };
const V2_RAS = { 0: 'const', 1: 'RAS', 2: 'master', 3: 'zones' };
const V2_FAN_AUTO = { 0: '2-speed', 1: '3-speed', 2: 'var-speed', 3: '4-speed' };
const wireOf = (table, value) => {
  const entry = Object.entries(table).find(([, name]) => name === value);
  return entry ? Number(entry[0]) : undefined;
};

/** The fan speeds a system accepts, from its "FanAuto" setting (python-izone). */
export const FAN_SPEEDS_BY_TYPE = {
  disabled: ['low', 'med', 'high'],
  '2-speed': ['low', 'high', 'auto'],
  '3-speed': ['low', 'med', 'high', 'auto'],
  'var-speed': ['low', 'med', 'high', 'auto'],
  '4-speed': ['low', 'med', 'high', 'top', 'auto'],
  unknown: ['low', 'med', 'high', 'top', 'auto'],
};

const number = (value) => {
  if (value === undefined || value === null || typeof value === 'boolean') {
    return null;
  }
  if (typeof value === 'string' && value.trim() === '') {
    return null;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

/**
 * A V2 temperature: hundredths of a degree (2250 = 22.5 °C). A few firmwares
 * pass a V1-style value through (22.5): a magnitude under 100 is taken as
 * degrees, as no room or duct reads under 1 °C in hundredths.
 */
export const fromHundredths = (value) => {
  const parsed = number(value);
  if (parsed === null) {
    return null;
  }
  return Math.abs(parsed) >= 100 ? Math.round(parsed) / 100 : parsed;
};
export const toHundredths = (celsius) => Math.round(celsius * 100);

const text = (value) => (value === undefined || value === null ? '' : String(value));
const oneOf = (value, allowed) => (allowed.includes(value) ? value : null);
const truthy = (value) => value === true || value === 'true' || value === 'on' || value === 1;

/** "23.5" for a setpoint: what the V1 commands take. */
export const formatSetpoint = (value) => (Math.round(value * 10) / 10).toFixed(1);

// --- Parsing -----------------------------------------------------------------

/** The system part of the model, from a V1 /SystemSettings document. */
export function parseSystemV1(doc) {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
    throw new IZoneInvalidResponse('SystemSettings is not an object');
  }
  const uid = text(doc.AirStreamDeviceUId).trim();
  const zoneCount = number(doc.NoOfZones);
  if (!uid || zoneCount === null) {
    throw new IZoneInvalidResponse('SystemSettings without AirStreamDeviceUId or NoOfZones');
  }
  return {
    uid,
    on: doc.SysOn === 'on',
    // "error" when the bridge cannot read the unit: unknown then.
    mode: oneOf(doc.SysMode, SYSTEM_MODES),
    fan: oneOf(doc.SysFan, FAN_SPEEDS),
    setpoint: number(doc.Setpoint),
    temp: number(doc.Temp),
    supply: number(doc.Supply),
    ras: oneOf(doc.RAS, Object.values(V2_RAS)),
    ctrlZone: number(doc.CtrlZone),
    ecoLock: truthy(doc.EcoLock),
    ecoMin: number(doc.EcoMin),
    ecoMax: number(doc.EcoMax),
    zoneCount: Math.max(0, Math.min(14, Math.trunc(zoneCount))),
    sysType: text(doc.SysType),
    unitType: text(doc.UnitType),
    fanAuto: doc.FanAuto === undefined ? 'disabled' : text(doc.FanAuto),
    freeAir: oneOf(doc.FreeAir, ['disabled', 'on', 'off']) ?? 'disabled',
    warnings: text(doc.Warnings).trim() || 'none',
    acError: text(doc.ACError).trim(),
    unitLocked: truthy(doc.UnitLocked),
    tag: text(doc.Tag1).trim(),
  };
}

/** The system part of the model, from a V2 Type 1 answer. */
export function parseSystemV2(answer) {
  const sys = answer?.SystemV2;
  const uid = text(answer?.AirStreamDeviceUId).trim();
  if (!uid || !sys || typeof sys !== 'object' || number(sys.NoOfZones) === null) {
    throw new IZoneInvalidResponse('SystemV2 without AirStreamDeviceUId or NoOfZones');
  }
  const fanAuto = !number(sys.FanAutoEn)
    ? 'disabled'
    : (V2_FAN_AUTO[number(sys.FanAutoType)] ?? 'unknown');
  return {
    uid,
    on: number(sys.SysOn) === 1,
    mode: V2_MODE[number(sys.SysMode)] ?? null,
    fan: V2_FAN[number(sys.SysFan)] ?? null,
    setpoint: fromHundredths(sys.Setpoint),
    temp: fromHundredths(sys.Temp),
    supply: fromHundredths(sys.Supply),
    ras: V2_RAS[number(sys.RAS)] ?? null,
    ctrlZone: number(sys.CtrlZone),
    ecoLock: number(sys.EcoLock) === 1,
    ecoMin: fromHundredths(sys.EcoMin ?? 1500),
    ecoMax: fromHundredths(sys.EcoMax ?? 3000),
    zoneCount: Math.max(0, Math.min(14, Math.trunc(number(sys.NoOfZones)))),
    sysType: text(sys.SysType),
    unitType: '',
    fanAuto,
    freeAir: !number(sys.iSaveEnable) ? 'disabled' : number(sys.iSaveOn) ? 'on' : 'off',
    warnings: text(sys.Warnings).trim() || 'none',
    acError: text(sys.ACError).trim(),
    unitLocked: number(sys.LockStatus) === 1,
    tag: text(sys.Tag1).trim(),
  };
}

/**
 * One zone of the model, from an entry of a V1 /ZonesX_Y list; `index` is its
 * place in the lists (0-based).
 */
export function parseZoneV1(doc, index) {
  if (!doc || typeof doc !== 'object') {
    throw new IZoneInvalidResponse('zone is not an object');
  }
  return {
    index,
    name: text(doc.Name).trim(),
    type: oneOf(doc.Type, ZONE_TYPES) ?? 'opcl',
    mode: oneOf(doc.Mode, ZONE_MODES),
    setpoint: number(doc.SetPoint),
    temp: number(doc.Temp),
  };
}

/** One zone of the model, from a V2 Type 2 answer. */
export function parseZoneV2(answer, index) {
  const zone = answer?.ZonesV2;
  if (!zone || typeof zone !== 'object' || number(zone.Index) !== index) {
    throw new IZoneInvalidResponse(`no ZonesV2 for the zone of index ${index}`);
  }
  return {
    index,
    name: text(zone.Name).trim(),
    type: V2_ZONE_TYPE[number(zone.ZoneType)] ?? 'opcl',
    mode: V2_ZONE_MODE[number(zone.Mode)] ?? null,
    setpoint: fromHundredths(zone.Setpoint),
    temp: fromHundredths(zone.Temp),
  };
}

/** The body of an answer: JSON, maybe followed by "{OK}". */
export function parseBody(body) {
  const trimmed = body.trim();
  if (trimmed.startsWith('{ERROR')) {
    throw new IZoneRefused(trimmed.slice(0, 40));
  }
  const json = trimmed.endsWith('{OK}') ? trimmed.slice(0, -4) : trimmed;
  try {
    return JSON.parse(json);
  } catch {
    throw new IZoneInvalidResponse(`not JSON: ${trimmed.slice(0, 40)}`);
  }
}

/** UTF-8 (zone names), else latin-1: some bridges put raw 0xFF bytes in fields. */
function decode(buffer) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    return buffer.toString('latin1');
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// --- Client ------------------------------------------------------------------

export class IZoneClient {
  /**
   * @param {object} options
   * @param {string} options.host "192.0.2.20" or "192.0.2.20:8080"
   * @param {object} [options.timings] overrides of DEFAULT_TIMINGS
   */
  constructor({ host, timings = {} }) {
    this.host = host;
    this.timings = { ...DEFAULT_TIMINGS, ...timings };
    /** 'v1' or 'v2' once known (`detect`). */
    this.api = null;
    /** V2: whether the bridge wants "Content-Type: application/json" (null: not known yet). */
    this.contentType = null;
    this.queue = Promise.resolve();
  }

  /** Runs `fn` after the requests already queued: one request at a time on the bridge. */
  exclusive(fn) {
    const run = this.queue.then(fn, fn);
    this.queue = run.catch(() => {});
    return run;
  }

  /**
   * One HTTP request. Resolves { status, body }; rejects IZoneUnreachable on
   * a network failure or a timeout.
   */
  request(method, path, { json, contentType = false, timeoutMs = this.timings.timeoutMs } = {}) {
    const [hostname, port] = this.host.split(':');
    const payload = json === undefined ? null : Buffer.from(JSON.stringify(json), 'utf8');
    const headers = { Connection: 'close' };
    if (payload) {
      headers['Content-Length'] = payload.length;
      // What python-izone sends (aiohttp, bytes body): octet-stream, unless the
      // bridge wants JSON.
      headers['Content-Type'] = contentType ? 'application/json' : 'application/octet-stream';
    }
    return new Promise((resolve, reject) => {
      const req = http.request(
        { method, hostname, port: port ? Number(port) : 80, path, headers, agent: false },
        (res) => {
          const chunks = [];
          res.on('data', (chunk) => chunks.push(chunk));
          res.on('end', () => {
            clearTimeout(timer);
            resolve({ status: res.statusCode, body: decode(Buffer.concat(chunks)) });
          });
          res.on('error', (err) => {
            clearTimeout(timer);
            reject(new IZoneUnreachable(err.message));
          });
        },
      );
      const timer = setTimeout(() => {
        req.destroy(new Error(`no answer within ${timeoutMs} ms`));
      }, timeoutMs);
      req.on('error', (err) => {
        clearTimeout(timer);
        reject(new IZoneUnreachable(err.code ?? err.message));
      });
      // Headers and body in one write: some bridges read the request at once.
      req.end(payload ?? undefined);
    });
  }

  async get(path, options) {
    const { status, body } = await this.request('GET', path, options);
    if (status >= 400) {
      throw new IZoneRefused(`HTTP ${status} for ${path}`);
    }
    return parseBody(body);
  }

  /** POST to a V2 endpoint, finding (once) the Content-Type the bridge wants. */
  async postV2(path, json, options = {}) {
    const modes = this.contentType === null ? [false, true] : [this.contentType];
    let last;
    for (const contentType of modes) {
      const { status, body } = await this.request('POST', path, { json, contentType, ...options });
      if (status === 200 && !body.trim().startsWith('{ERROR')) {
        this.contentType = contentType;
        return body;
      }
      last = status === 200 ? new IZoneRefused(body.trim().slice(0, 40)) : null;
      last ??= new IZoneRefused(`HTTP ${status} for ${path}`);
    }
    throw last;
  }

  /**
   * A V2 read. A bridge applying a command answers {ERROR} for a moment: one
   * more try after a short pause, as python-izone does.
   */
  async requestV2(type, no = 0, options = {}) {
    const json = { iZoneV2Request: { Type: type, No: no, No1: 0 } };
    try {
      return parseBody(await this.postV2('/iZoneRequestV2', json, options));
    } catch (err) {
      if (!(err instanceof IZoneRefused) || this.contentType === null) {
        throw err;
      }
      await sleep(this.timings.busyRetryMs);
      return parseBody(await this.postV2('/iZoneRequestV2', json, options));
    }
  }

  /**
   * Which API the bridge speaks: V2 first (recent bridges may know nothing
   * else), then V1, whatever went wrong with V2 (a V1 bridge may drop the
   * connection on an unknown page). Returns the system part of the model.
   */
  detect(options = {}) {
    return this.exclusive(async () => {
      try {
        const system = parseSystemV2(await this.requestV2(1, 0, options));
        this.api = 'v2';
        return system;
      } catch {
        this.contentType = null;
      }
      const system = parseSystemV1(await this.get('/SystemSettings', options));
      this.api = 'v1';
      return system;
    });
  }

  /**
   * Reads the whole system: { api, system, zones }. Each request takes its
   * own turn in the queue, so a command waits for one request, not for the
   * whole sweep (up to 15 requests in V2).
   */
  async readAll() {
    if (!this.api) {
      await this.detect();
    }
    const one = (fn) => this.exclusive(fn);
    if (this.api === 'v2') {
      const system = parseSystemV2(await one(() => this.requestV2(1)));
      const zones = [];
      // One zone per request, one after the other (the bridge queues them).
      for (let index = 0; index < system.zoneCount; index += 1) {
        zones.push(parseZoneV2(await one(() => this.requestV2(2, index)), index));
      }
      return { api: 'v2', system, zones };
    }
    {
      const system = parseSystemV1(await one(() => this.get('/SystemSettings')));
      const zones = [];
      for (const [first, last] of [
        [1, 4],
        [5, 8],
        [9, 12],
        [13, 14],
      ]) {
        if (first > system.zoneCount) {
          break;
        }
        const list = await one(() => this.get(`/Zones${first}_${last}`));
        if (!Array.isArray(list)) {
          throw new IZoneInvalidResponse(`Zones${first}_${last} is not a list`);
        }
        const docs = list.slice(0, Math.min(last, system.zoneCount) - first + 1);
        // The zone is its place in the list (python-izone does the same):
        // the commands address it by that number, whatever its Index says.
        docs.forEach((doc, offset) => zones.push(parseZoneV1(doc, first - 1 + offset)));
      }
      return { api: 'v1', system, zones };
    }
  }

  // --- Commands --------------------------------------------------------------

  /**
   * Sends one command: `v1` [path, body] or `v2` body, whichever the bridge
   * speaks. A V2 {ERROR} is tried again until `budgetMs` is spent.
   */
  async command({ v1, v2 }, { budgetMs = 4000 } = {}) {
    // A time budget, not a date: the monotonic clock. Everything counts in
    // it (the wait in the queue too), and nothing is sent once it is spent:
    // Gladys would show a failure while the unit changes anyway.
    const now = () => performance.now();
    const deadline = now() + budgetMs;
    let refused = null;
    const left = () => {
      const ms = Math.min(this.timings.timeoutMs, deadline - now());
      if (ms < 100) {
        // A bridge that kept refusing says so, rather than "no answer".
        throw refused ?? new IZoneUnreachable(`no answer within ${budgetMs} ms`);
      }
      return ms;
    };
    if (!this.api) {
      await this.detect({ timeoutMs: left() });
    }
    for (;;) {
      try {
        return await this.exclusive(async () => {
          const timeoutMs = left();
          if (this.api === 'v2') {
            return this.postV2('/iZoneCommandV2', v2, { timeoutMs });
          }
          const [path, json] = v1;
          const { status, body } = await this.request('POST', path, { json, timeoutMs });
          if (status >= 400 || body.trim().startsWith('{ERROR')) {
            throw new IZoneRefused(status >= 400 ? `HTTP ${status}` : body.trim().slice(0, 40));
          }
          return body;
        });
      } catch (err) {
        const retry =
          err instanceof IZoneRefused &&
          this.api === 'v2' &&
          now() + this.timings.busyRetryMs < deadline;
        if (!retry) {
          throw err;
        }
        refused = err;
        await sleep(this.timings.busyRetryMs);
      }
    }
  }

  setPower(on, options) {
    return this.command(
      { v1: ['/SystemON', { SystemON: on ? 'on' : 'off' }], v2: { SysOn: on ? 1 : 0 } },
      options,
    );
  }

  setMode(mode, options) {
    return this.command(
      { v1: ['/SystemMODE', { SystemMODE: mode }], v2: { SysMode: wireOf(V2_MODE, mode) } },
      options,
    );
  }

  setFan(fan, options) {
    return this.command(
      {
        // The V1 command says "medium" where the reads say "med".
        v1: ['/SystemFAN', { SystemFAN: fan === 'med' ? 'medium' : fan }],
        v2: { SysFan: wireOf(V2_FAN, fan) },
      },
      options,
    );
  }

  setUnitSetpoint(value, options) {
    return this.command(
      {
        v1: ['/UnitSetpoint', { UnitSetpoint: formatSetpoint(value) }],
        v2: { SysSetpoint: toHundredths(value) },
      },
      options,
    );
  }

  /**
   * The mode of a zone. V1 has no "auto" word: the temperature control is
   * selected by sending the setpoint (`setpoint`, the current one).
   */
  setZoneMode(index, mode, setpoint, options) {
    const command = mode === 'auto' ? formatSetpoint(setpoint) : mode;
    return this.command(
      {
        v1: ['/ZoneCommand', { ZoneCommand: { ZoneNo: String(index + 1), Command: command } }],
        v2: { ZoneMode: { Index: index, Mode: wireOf(V2_ZONE_MODE, mode) } },
      },
      options,
    );
  }

  /** The setpoint of a zone (V1: also puts the zone in temperature control). */
  setZoneSetpoint(index, value, options) {
    return this.command(
      {
        v1: [
          '/ZoneCommand',
          { ZoneCommand: { ZoneNo: String(index + 1), Command: formatSetpoint(value) } },
        ],
        v2: { ZoneSetpoint: { Index: index, Setpoint: toHundredths(value) } },
      },
      options,
    );
  }
}
