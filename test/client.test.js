// -----------------------------------------------------------------------------
// The client of the bridge against the fake bridge (both APIs), the parsing of
// the answers, and the UDP discovery against the fake bridge's UDP answer.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import dgram from 'node:dgram';
import {
  IZoneClient,
  IZoneInvalidResponse,
  IZoneRefused,
  IZoneUnreachable,
  fromHundredths,
  parseBody,
} from '../src/izone/client.js';
import { DISCOVERY_REQUEST, bridgesFrom, parseAnswer } from '../src/izone/discovery.js';
import { FakeBridge } from './helpers/fakeBridge.js';
import { FAST_CLIENT } from './helpers/world.js';

async function bridgeWith(t, fixture, options) {
  const bridge = await new FakeBridge(fixture, options).start();
  t.after(() => bridge.stop());
  return { bridge, client: new IZoneClient({ host: bridge.address, timings: FAST_CLIENT }) };
}

test('V1: the whole system, zones of every group, the words of the API', async (t) => {
  const { bridge, client } = await bridgeWith(t, 'v1-eight-zones');
  const { api, system, zones } = await client.readAll();
  assert.equal(api, 'v1');
  assert.equal(system.uid, '000000123');
  assert.equal(system.on, true);
  assert.equal(system.mode, 'cool');
  assert.equal(system.fan, 'auto');
  assert.equal(system.setpoint, 21);
  assert.equal(system.temp, 23.9);
  assert.equal(system.supply, 14.2);
  assert.equal(system.ras, 'master');
  assert.equal(system.ctrlZone, 13);
  assert.equal(system.fanAuto, '3-speed');
  assert.equal(system.acError, 'OK');
  assert.equal(zones.length, 8);
  assert.deepEqual(zones[1], {
    index: 1,
    name: 'Zone 22',
    type: 'auto',
    mode: 'close',
    setpoint: 23,
    temp: 24.889999,
  });
  assert.deepEqual(
    zones.map((zone) => zone.type),
    ['auto', 'auto', 'auto', 'auto', 'auto', 'opcl', 'const', 'opcl'],
  );
  // V2 first (refused: no such page on a V1 bridge), then V1; no Zones9_12.
  const paths = bridge.requests.map((req) => `${req.method} ${req.path}`);
  assert.ok(paths.includes('GET /Zones5_8'));
  assert.ok(!paths.includes('GET /Zones9_12'));
});

test('V1 commands: the exact bodies of the iZone document', async (t) => {
  const { bridge, client } = await bridgeWith(t, 'v1-eight-zones');
  await client.readAll();
  await client.setPower(false);
  await client.setMode('heat');
  await client.setFan('med');
  await client.setUnitSetpoint(23.5);
  await client.setZoneMode(4, 'close', 21.5);
  await client.setZoneMode(4, 'auto', 21.5);
  await client.setZoneSetpoint(0, 24);
  assert.deepEqual(bridge.commands, [
    { path: '/SystemON', body: { SystemON: 'off' } },
    { path: '/SystemMODE', body: { SystemMODE: 'heat' } },
    { path: '/SystemFAN', body: { SystemFAN: 'medium' } },
    { path: '/UnitSetpoint', body: { UnitSetpoint: '23.5' } },
    { path: '/ZoneCommand', body: { ZoneCommand: { ZoneNo: '5', Command: 'close' } } },
    { path: '/ZoneCommand', body: { ZoneCommand: { ZoneNo: '5', Command: '21.5' } } },
    { path: '/ZoneCommand', body: { ZoneCommand: { ZoneNo: '1', Command: '24.0' } } },
  ]);
  const { system, zones } = await client.readAll();
  assert.equal(system.on, false);
  assert.equal(system.fan, 'med');
  assert.equal(zones[4].mode, 'auto');
  assert.equal(zones[0].mode, 'auto', 'a V1 setpoint selects the temperature control');
});

test('V2: enums and hundredths, one request per zone, the Content-Type it wants', async (t) => {
  for (const contentType of [false, true]) {
    const { bridge, client } = await bridgeWith(t, 'v2-three-zones', { contentType });
    const { api, system, zones } = await client.readAll();
    assert.equal(api, 'v2');
    assert.equal(client.contentType, contentType);
    assert.equal(system.mode, 'heat');
    assert.equal(system.fan, 'auto');
    assert.equal(system.temp, 20.45);
    assert.equal(system.ecoMin, 16);
    assert.equal(system.ecoMax, 28);
    assert.equal(system.ras, 'zones');
    assert.equal(system.warnings, 'filter');
    assert.deepEqual(
      zones.map(({ name, type, mode, setpoint }) => ({ name, type, mode, setpoint })),
      [
        { name: 'Kitchen', type: 'auto', mode: 'auto', setpoint: 21.5 },
        { name: 'Lounge', type: 'opcl', mode: 'close', setpoint: 23 },
        { name: 'Hall', type: 'const', mode: 'open', setpoint: 22 },
      ],
    );
    const reads = bridge.requests.filter((req) => req.path === '/iZoneRequestV2');
    // Never GET on a V2 bridge once known.
    assert.equal(bridge.requests.filter((req) => req.method === 'GET').length, 0);
    assert.ok(reads.length >= 4);
  }
});

test('V2 commands: the bodies, and a busy bridge tried again', async (t) => {
  const { bridge, client } = await bridgeWith(t, 'v2-three-zones');
  await client.readAll();
  bridge.busy = 2;
  await client.setPower(false);
  await client.setMode('dry');
  await client.setFan('top');
  await client.setUnitSetpoint(22.5);
  await client.setZoneMode(1, 'open', 23);
  await client.setZoneSetpoint(0, 20);
  assert.deepEqual(
    bridge.commands.map((command) => command.body),
    [
      { SysOn: 0 },
      { SysOn: 0 },
      { SysOn: 0 },
      { SysMode: 4 },
      { SysFan: 5 },
      { SysSetpoint: 2250 },
      { ZoneMode: { Index: 1, Mode: 1 } },
      { ZoneSetpoint: { Index: 0, Setpoint: 2000 } },
    ],
  );
  bridge.busy = 1000;
  await assert.rejects(client.setPower(true, { budgetMs: 300 }), IZoneRefused);
});

test('a bridge that does not answer, or answers nonsense', async (t) => {
  const { bridge, client } = await bridgeWith(t, 'v1-eight-zones');
  bridge.online = false;
  await assert.rejects(client.readAll(), IZoneUnreachable);
  bridge.online = true;
  bridge.delayMs = 1000;
  await assert.rejects(client.readAll(), IZoneUnreachable, 'timeout');
  bridge.delayMs = 0;
  assert.equal((await client.readAll()).api, 'v1');
  bridge.doc.documents.SystemSettings = { hello: 'world' };
  await assert.rejects(client.readAll(), IZoneInvalidResponse);
  assert.deepEqual(parseBody('{"a":1}{OK}'), { a: 1 });
  assert.throws(() => parseBody('{ERROR}'), IZoneRefused);
  assert.equal(fromHundredths(2045), 20.45);
  assert.equal(fromHundredths(22.5), 22.5);
  assert.equal(fromHundredths(null), null);
});

test('discovery: the answer of the fake bridge to a real IASD datagram', async (t) => {
  const bridge = await new FakeBridge('v1-eight-zones').startUdp();
  t.after(() => bridge.stop());
  const socket = dgram.createSocket('udp4');
  t.after(() => socket.close());
  const answer = await new Promise((resolve) => {
    socket.on('message', (message, remote) => resolve({ message, remote }));
    socket.send(DISCOVERY_REQUEST, bridge.udpPort, '127.0.0.1');
  });
  assert.deepEqual(parseAnswer(answer.message, answer.remote.address), {
    uid: '000000123',
    host: '192.0.2.20',
  });
  const replies = [
    { source_ip: '192.0.2.21', payload_base64: Buffer.from('IASD').toString('base64') },
    { source_ip: '192.0.2.20', payload_base64: answer.message.toString('base64') },
    {
      source_ip: '192.0.2.30',
      payload_base64: Buffer.from('ASPort_12107,Mac_000000099,IP_none').toString('base64'),
    },
    {
      source_ip: '192.0.2.31',
      payload_base64: Buffer.from('ASPort_12107,Mac_000000000,IP_192.0.2.31').toString('base64'),
    },
  ];
  assert.deepEqual(bridgesFrom(replies), [
    { uid: '000000099', host: '192.0.2.30' },
    { uid: '000000123', host: '192.0.2.20' },
  ]);
});

test('a V1 bridge that drops the connection on the V2 page is still found', async (t) => {
  const { bridge, client } = await bridgeWith(t, 'v1-eight-zones');
  bridge.dropUnknown = true;
  assert.equal((await client.readAll()).api, 'v1');
});

test('a command waits for one request of a read, not for the whole read', async (t) => {
  const { bridge, client } = await bridgeWith(t, 'v2-three-zones');
  await client.readAll();
  bridge.delayMs = 150;
  const reading = client.readAll();
  await new Promise((resolve) => setTimeout(resolve, 50));
  const start = performance.now();
  await client.setPower(false, { budgetMs: 4000 });
  const took = performance.now() - start;
  await reading;
  // The read takes 4 requests (600 ms); the command, the end of one and its own.
  assert.ok(took < 450, `the command took ${Math.round(took)} ms`);
  // Nothing is sent once the budget is spent.
  bridge.delayMs = 400;
  const slow = client.readAll();
  await new Promise((resolve) => setTimeout(resolve, 20));
  const sent = bridge.commands.length;
  await assert.rejects(client.setPower(true, { budgetMs: 300 }), IZoneUnreachable);
  await slow;
  assert.equal(bridge.commands.length, sent);
});
