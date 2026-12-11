// -----------------------------------------------------------------------------
// A fake iZone bridge: the local HTTP API served on 127.0.0.1 from the
// documents of test/fixtures/izone, with the habits python-izone found on real
// bridges:
//   - V1 (fixture `v1-…`): GET /SystemSettings and /ZonesX_Y; POST /SystemON,
//     /SystemMODE, /SystemFAN ("medium"), /UnitSetpoint, /ZoneCommand
//     (a number selects the temperature control of the zone); "{OK}" after a
//     command, "{ERROR}" for a command it does not understand. No V2.
//   - V2 (fixture `v2-…`, a V2-only bridge): POST /iZoneRequestV2 (Type 1, 2)
//     and /iZoneCommandV2; `contentType` true/false: understands only the
//     requests with/without "Content-Type: application/json" ({ERROR} for the
//     others); `busy`: answers {ERROR} to that many commands first. No V1.
//   - offline: the connection is dropped; `failNext`: HTTP 500; `delayMs`:
//     slow answers; `dropUnknown` (V1): the connection dropped on a V2 page.
//   - UDP (`startUdp`): answers "IASD" with "ASPort_12107,Mac_<id>,IP_<ip>".
// The fake edits the documents itself, without the parser of the
// integration: the tests do not check the code with itself.
// Also used by tools/fake-izone.mjs for the test of the Docker image.
// -----------------------------------------------------------------------------

import http from 'node:http';
import dgram from 'node:dgram';
import { readFileSync } from 'node:fs';

const FIXTURES = new URL('../fixtures/izone/', import.meta.url);
export const FIXTURE_NAMES = ['v1-eight-zones', 'v2-three-zones'];

export const loadFixture = (name) =>
  JSON.parse(readFileSync(new URL(`${name}.json`, FIXTURES), 'utf8'));

const V1_FAN = { low: 'low', medium: 'med', high: 'high', top: 'top', auto: 'auto' };
const V1_GROUPS = { Zones1_4: [1, 4], Zones5_8: [5, 8], Zones9_12: [9, 12], Zones13_14: [13, 14] };

export class FakeBridge {
  constructor(fixture = 'v1-eight-zones', { contentType = false } = {}) {
    this.fixture = fixture;
    this.doc = loadFixture(fixture);
    this.api = this.doc.api;
    this.contentType = contentType;
    this.online = true;
    this.failNext = 0;
    this.busy = 0;
    this.delayMs = 0;
    // A V1 bridge that drops the connection on a page it does not know.
    this.dropUnknown = false;
    /** @type {Array<{ method: string, path: string, body: string, contentType: boolean }>} */
    this.requests = [];
    this.server = null;
    this.udp = null;
    this.sockets = new Set();
  }

  get id() {
    return this.api === 'v1'
      ? this.doc.documents.SystemSettings.AirStreamDeviceUId
      : this.doc.system.AirStreamDeviceUId;
  }

  get address() {
    return `${this.host}:${this.port}`;
  }

  /** The system document (V1 SystemSettings or V2 SystemV2). */
  get system() {
    return this.api === 'v1' ? this.doc.documents.SystemSettings : this.doc.system.SystemV2;
  }

  /** The document of a zone, by index (0-based). */
  zone(index) {
    if (this.api === 'v2') {
      return this.doc.zones[index].ZonesV2;
    }
    const group = Object.keys(V1_GROUPS).find((name) => {
      const [first, last] = V1_GROUPS[name];
      return index + 1 >= first && index + 1 <= last;
    });
    return this.doc.documents[group].find((zone) => zone.Index === index);
  }

  /** Commands received (POST), parsed. */
  get commands() {
    return this.requests
      .filter((req) => req.method === 'POST' && !req.path.includes('Request'))
      .map((req) => ({ path: req.path, body: JSON.parse(req.body) }));
  }

  async start(port = 0, host = '127.0.0.1') {
    this.server = http.createServer((req, res) => this.handle(req, res));
    this.server.on('connection', (socket) => {
      this.sockets.add(socket);
      socket.on('close', () => this.sockets.delete(socket));
    });
    await new Promise((resolve) => this.server.listen(port, host, resolve));
    this.host = host;
    this.port = this.server.address().port;
    return this;
  }

  /** Answers the UDP discovery request, as the bridge does on port 12107. */
  async startUdp(port = 0, host = '127.0.0.1', announcedIp = '192.0.2.20') {
    this.udp = dgram.createSocket('udp4');
    this.udp.on('message', (message, remote) => {
      if (message.toString('latin1') === 'IASD') {
        const answer = Buffer.from(`ASPort_12107,Mac_${this.id},IP_${announcedIp}`, 'latin1');
        this.udp.send(answer, remote.port, remote.address);
      }
    });
    await new Promise((resolve) => this.udp.bind(port, host, resolve));
    this.udpPort = this.udp.address().port;
    return this;
  }

  async stop() {
    for (const socket of this.sockets) {
      socket.destroy();
    }
    if (this.udp) {
      await new Promise((resolve) => this.udp.close(resolve));
      this.udp = null;
    }
    if (this.server) {
      await new Promise((resolve) => this.server.close(resolve));
      this.server = null;
    }
  }

  handle(req, res) {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      const body = Buffer.concat(chunks).toString('utf8');
      this.requests.push({
        method: req.method,
        path: req.url,
        body,
        contentType: req.headers['content-type'] === 'application/json',
      });
      if (!this.online) {
        req.socket.destroy();
        return;
      }
      if (this.failNext > 0) {
        this.failNext -= 1;
        res.writeHead(500).end();
        return;
      }
      setTimeout(() => this.answer(req, res, body), this.delayMs);
    });
  }

  send(res, status, text) {
    res.writeHead(status, { 'Content-Type': 'text/plain' }).end(text);
  }

  answer(req, res, body) {
    if (this.api === 'v1') {
      return this.answerV1(req, res, body);
    }
    return this.answerV2(req, res, body);
  }

  answerV1(req, res, body) {
    const path = req.url.replace(/^\//, '');
    if (this.dropUnknown && path.includes('V2')) {
      req.socket.destroy();
      return undefined;
    }
    if (req.method === 'GET') {
      if (path === 'SystemSettings') {
        return this.send(res, 200, JSON.stringify(this.system));
      }
      if (V1_GROUPS[path] && this.doc.documents[path]) {
        return this.send(res, 200, JSON.stringify(this.doc.documents[path]));
      }
      return this.send(res, 404, 'Not found');
    }
    let json;
    try {
      json = JSON.parse(body);
    } catch {
      return this.send(res, 200, '{ERROR}');
    }
    const sys = this.system;
    const value = json[path];
    switch (path) {
      case 'SystemON':
        sys.SysOn = value;
        break;
      case 'SystemMODE':
        sys.SysMode = value;
        break;
      case 'SystemFAN':
        if (!V1_FAN[value]) {
          return this.send(res, 200, '{ERROR}');
        }
        sys.SysFan = V1_FAN[value];
        break;
      case 'UnitSetpoint':
        sys.Setpoint = value;
        break;
      case 'ZoneCommand': {
        const zone = this.zone(Number(value.ZoneNo) - 1);
        if (!zone) {
          return this.send(res, 200, '{ERROR}');
        }
        if (value.Command === 'open' || value.Command === 'close') {
          zone.Mode = value.Command;
        } else {
          zone.SetPoint = Number(value.Command);
          zone.Mode = 'auto';
        }
        break;
      }
      default:
        return this.send(res, 404, 'Not found');
    }
    return this.send(res, 200, '{OK}');
  }

  answerV2(req, res, body) {
    if (req.method !== 'POST') {
      return this.send(res, 404, 'Not found');
    }
    const last = this.requests[this.requests.length - 1];
    if (last.contentType !== this.contentType) {
      return this.send(res, 200, '{ERROR}');
    }
    let json;
    try {
      json = JSON.parse(body);
    } catch {
      return this.send(res, 200, '{ERROR}');
    }
    if (req.url === '/iZoneRequestV2') {
      const { Type, No } = json.iZoneV2Request ?? {};
      if (Type === 1) {
        return this.send(res, 200, JSON.stringify(this.doc.system));
      }
      if (Type === 2 && this.doc.zones[No]) {
        return this.send(res, 200, JSON.stringify(this.doc.zones[No]));
      }
      return this.send(res, 200, '{ERROR}');
    }
    if (req.url !== '/iZoneCommandV2') {
      return this.send(res, 404, 'Not found');
    }
    if (this.busy > 0) {
      this.busy -= 1;
      return this.send(res, 200, '{ERROR}');
    }
    const sys = this.system;
    const [[name, value]] = Object.entries(json);
    if (['SysOn', 'SysMode', 'SysFan'].includes(name)) {
      sys[name] = value;
    } else if (name === 'SysSetpoint') {
      sys.Setpoint = value;
    } else if (name === 'ZoneMode' || name === 'ZoneSetpoint') {
      const zone = this.doc.zones[value.Index]?.ZonesV2;
      if (!zone) {
        return this.send(res, 200, '{ERROR}');
      }
      if (name === 'ZoneMode') {
        zone.Mode = value.Mode;
      } else {
        zone.Setpoint = value.Setpoint;
      }
    } else {
      return this.send(res, 200, '{ERROR}');
    }
    return this.send(res, 200, '{OK}');
  }
}
