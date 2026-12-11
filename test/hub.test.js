// -----------------------------------------------------------------------------
// The integration end to end: SDK fake Gladys ⇄ hub ⇄ fake bridge over HTTP.
// States, commands (accepted and refused), alerts and their trigger, the
// bridge going away, the UDP search through the core, the actions.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SYSTEM_KEYS, ZONE_KEYS } from '../src/devices.js';
import { FakeBridge, createWorld, createdWorld, scanReply } from './helpers/world.js';

const failed = (ack) => {
  assert.equal(ack.success, false, JSON.stringify(ack));
  assert.equal(typeof ack.error.fr, 'string', JSON.stringify(ack.error));
  return ack.error;
};

/** onSetValue on a feature of a device, as the dashboard does. */
const set = (world, deviceId, featureId, value) =>
  world.fake.setValue(world.device(deviceId), { external_id: featureId }, value);

test('V1 system: the states of the unit and of the zones', async (t) => {
  const world = await createdWorld(t);
  const sys = world.system();
  assert.equal(world.state(sys.feature(SYSTEM_KEYS.POWER)), 1);
  assert.equal(world.state(sys.feature(SYSTEM_KEYS.MODE)), 1, 'cool');
  assert.equal(world.state(sys.feature(SYSTEM_KEYS.FAN)), 0, 'auto');
  // RAS master, CtrlZone 13 > 8 zones: the unit sets its own target.
  assert.equal(world.state(sys.feature(SYSTEM_KEYS.TARGET)), 21);
  assert.equal(world.state(sys.feature(SYSTEM_KEYS.RETURN)), 23.9);
  assert.equal(world.state(sys.feature(SYSTEM_KEYS.SUPPLY)), 14.2);
  assert.equal(world.state(sys.feature(SYSTEM_KEYS.ALERTS)), 'No alert');
  assert.equal(world.state(world.zone(2).feature(ZONE_KEYS.MODE)), 'auto');
  assert.equal(world.state(world.zone(2).feature(ZONE_KEYS.TARGET)), 23);
  assert.equal(world.state(world.zone(2).feature(ZONE_KEYS.TEMPERATURE)), 24.129999);
  assert.equal(world.state(world.zone(5).feature(ZONE_KEYS.MODE)), 'open');
  const opcl = world.device(world.zone(5).device);
  assert.deepEqual(
    opcl.features.map((feature) => feature.supported_options?.map((option) => option.value)),
    [['open', 'close']],
    'an open/close zone: the mode only',
  );
  // 3-speed fan: low, med, high, auto.
  const fan = world
    .device(sys.device)
    .features.find((feature) => feature.external_id === sys.feature(SYSTEM_KEYS.FAN));
  assert.deepEqual(
    fan.supported_options.map((option) => option.value),
    [1, 3, 5, 0],
  );
  assert.equal(world.fake.connectionStatus.connected, true);
});

test('V2 system: a zone sets the unit target, the filter alert is shown, not fired', async (t) => {
  const world = await createdWorld(t, { fixture: 'v2-three-zones' });
  const sys = world.system();
  assert.equal(world.state(sys.feature(SYSTEM_KEYS.MODE)), 2, 'heat');
  assert.equal(world.state(sys.feature(SYSTEM_KEYS.TARGET)), 21.5, 'the setpoint of Kitchen');
  assert.equal(world.state(sys.feature(SYSTEM_KEYS.RETURN)), 20.45);
  assert.equal(
    world.state(sys.feature(SYSTEM_KEYS.ALERTS)),
    'The filter of the unit needs a service',
  );
  assert.deepEqual(world.fake.sceneEvents, []);
  assert.equal(world.state(world.zone(1).feature(ZONE_KEYS.MODE)), 'close');
});

test('commands of the unit: on/off, mode, fan, setpoint (V1)', async (t) => {
  const world = await createdWorld(t);
  const sys = world.system();
  const ok = async (key, value) => {
    const ack = await set(world, sys.device, sys.feature(key), value);
    assert.equal(ack.success, true, JSON.stringify(ack));
  };
  await ok(SYSTEM_KEYS.POWER, 0);
  await ok(SYSTEM_KEYS.MODE, 2);
  await ok(SYSTEM_KEYS.FAN, 3);
  await ok(SYSTEM_KEYS.TARGET, 23.4);
  assert.deepEqual(
    world.bridge.commands.map((command) => command.body),
    [
      { SystemON: 'off' },
      { SystemMODE: 'heat' },
      { SystemFAN: 'medium' },
      { UnitSetpoint: '23.5' },
    ],
  );
  await world.hub.idle();
  assert.equal(world.state(sys.feature(SYSTEM_KEYS.POWER)), 0);
  assert.equal(world.state(sys.feature(SYSTEM_KEYS.TARGET)), 23.5);

  // Refused: a fan speed the system has not, a setpoint out of range.
  assert.match(
    failed(await set(world, sys.device, sys.feature(SYSTEM_KEYS.FAN), 7)).en,
    /not available/,
  );
  assert.match(
    failed(await set(world, sys.device, sys.feature(SYSTEM_KEYS.TARGET), 31)).fr,
    /15 à 30/,
  );
  assert.equal(world.bridge.commands.length, 4, 'nothing sent');
  // The real value is back on the screen.
  assert.equal(world.state(sys.feature(SYSTEM_KEYS.TARGET)), 23.5);
});

test('the unit setpoint of a system controlled by a zone is refused (V2), the zone one is not', async (t) => {
  const world = await createdWorld(t, { fixture: 'v2-three-zones' });
  const sys = world.system();
  const error = failed(await set(world, sys.device, sys.feature(SYSTEM_KEYS.TARGET), 23));
  assert.match(error.en, /follows the zone "Kitchen \(iZone\)"/);
  // Economy lock: 16-28.
  assert.match(
    failed(await set(world, world.zone(0).device, world.zone(0).feature(ZONE_KEYS.TARGET), 29)).en,
    /16 to 28/,
  );
  const ack = await set(world, world.zone(0).device, world.zone(0).feature(ZONE_KEYS.TARGET), 23);
  assert.equal(ack.success, true);
  assert.deepEqual(world.bridge.commands.at(-1).body, {
    ZoneSetpoint: { Index: 0, Setpoint: 2300 },
  });
  await world.hub.refresh();
  assert.equal(world.state(sys.feature(SYSTEM_KEYS.TARGET)), 23, 'the unit target follows');
});

test('zone modes: open, close, auto; auto refused on an open/close zone', async (t) => {
  const world = await createdWorld(t);
  const zone = (index) => [world.zone(index).device, world.zone(index).feature(ZONE_KEYS.MODE)];
  assert.equal((await set(world, ...zone(0), 'open')).success, true);
  assert.equal((await set(world, ...zone(1), 'auto')).success, true);
  assert.match(failed(await set(world, ...zone(5), 'auto')).en, /no temperature control/);
  assert.equal(failed(await set(world, ...zone(5), 'banana')).en, 'Value not accepted.');
  assert.deepEqual(
    world.bridge.commands.map((command) => command.body.ZoneCommand),
    [
      { ZoneNo: '1', Command: 'open' },
      // V1: auto = the current setpoint of the zone.
      { ZoneNo: '2', Command: '23.0' },
    ],
  );
  await world.hub.refresh();
  assert.equal(world.state(world.zone(1).feature(ZONE_KEYS.MODE)), 'auto');
});

test('read only: every command refused, nothing sent', async (t) => {
  const world = await createdWorld(t, { config: { allow_control: false } });
  const sys = world.system();
  assert.match(
    failed(await set(world, sys.device, sys.feature(SYSTEM_KEYS.POWER), 0)).en,
    /Control is off/,
  );
  failed(await world.fake.sceneAction('set_all_zones', { mode: 'close' }));
  failed(await world.fake.widgetAction('overview', 'power_off'));
  assert.deepEqual(world.bridge.commands, []);
});

test('a command the bridge refuses, a bridge gone: red messages', async (t) => {
  const world = await createdWorld(t, { fixture: 'v2-three-zones' });
  const sys = world.system();
  world.bridge.busy = 1000;
  world.hub.timings.commandBudgetMs = 300;
  assert.match(
    failed(await set(world, sys.device, sys.feature(SYSTEM_KEYS.POWER), 0)).en,
    /refused/,
  );
  world.bridge.busy = 0;
  world.bridge.online = false;
  assert.match(
    failed(await set(world, sys.device, sys.feature(SYSTEM_KEYS.POWER), 0)).en,
    /does not answer/,
  );
});

test('the bridge going away: one alert, the trigger once, the connection status; and back', async (t) => {
  const world = await createdWorld(t);
  world.bridge.online = false;
  for (let read = 0; read < 5; read += 1) {
    await world.hub.refresh();
  }
  await world.hub.idle();
  assert.equal(world.fake.connectionStatus.connected, false);
  assert.match(world.fake.connectionStatus.message.en, /does not answer/);
  assert.equal(world.fake.sceneEvents.length, 1);
  assert.equal(world.fake.sceneEvents[0].key, 'alert_raised');
  assert.equal(world.fake.sceneEvents[0].data.kind, 'unreachable');
  assert.match(world.state(world.system().feature(SYSTEM_KEYS.ALERTS)), /does not answer/);
  world.bridge.online = true;
  await world.hub.refresh();
  assert.equal(world.fake.connectionStatus.connected, true);
  assert.equal(world.state(world.system().feature(SYSTEM_KEYS.ALERTS)), 'No alert');
});

test('a bridge found again at another address: the outage alert ends, the trigger fired once', async (t) => {
  const world = await createdWorld(t, {
    config: { host: '' },
    scanResults: {
      'udp-active-broadcast': [scanReply('ASPort_12107,Mac_000000123,IP_127.0.0.1')],
    },
  });
  world.bridge.online = false;
  for (let read = 0; read < 3; read += 1) {
    await world.hub.refresh();
  }
  await world.hub.idle();
  assert.equal(world.fake.sceneEvents.length, 1);
  // The search answers with another address of the same bridge.
  const moved = await new FakeBridge('v1-eight-zones').start();
  t.after(() => moved.stop());
  world.hub.useHost(moved.address);
  assert.equal(world.fake.connectionStatus.connected, false, 'not connected before an answer');
  await world.hub.refresh();
  assert.equal(world.fake.connectionStatus.connected, true);
  assert.equal(world.state(world.system().feature(SYSTEM_KEYS.ALERTS)), 'No alert');
  assert.equal(world.fake.sceneEvents.length, 1);
});

test('a new fault of the unit fires the trigger with its code, once', async (t) => {
  const world = await createdWorld(t);
  world.bridge.system.ACError = 'E05';
  await world.hub.refresh();
  await world.hub.refresh();
  await world.hub.idle();
  assert.equal(world.fake.sceneEvents.length, 1);
  assert.deepEqual(world.fake.sceneEvents[0].data, {
    device: world.system().device,
    kind: 'ac_error',
    code: 'E05',
    message: 'The unit reports the fault E05',
  });
  world.bridge.system.ACError = ' OK';
  await world.hub.refresh();
  assert.equal(world.state(world.system().feature(SYSTEM_KEYS.ALERTS)), 'No alert');
});

test('search: the bridge found through the core, read at the address it gives', async (t) => {
  const world = await createWorld({
    config: { host: '' },
    scanResults: {
      'udp-active-broadcast': [
        scanReply('IASD'),
        scanReply('ASPort_12107,Mac_000000123,IP_127.0.0.1'),
      ],
    },
  });
  t.after(() => world.close());
  const [scan] = world.fake.scans;
  assert.equal(scan.type, 'udp-active-broadcast');
  assert.equal(scan.port, 12107);
  assert.equal(Buffer.from(scan.payload_base64, 'base64').toString(), 'IASD');
  assert.equal(world.fake.discoveredDevices.length, 9);
  assert.equal(world.fake.connectionStatus.connected, true);
  // No HOST param: the address of a bridge found by the search may change.
  assert.equal(
    world.fake.discoveredDevices[0].params.find((param) => param.name === 'HOST'),
    undefined,
  );
});

test('search: nothing found, the user is told to enter the address', async (t) => {
  const world = await createWorld({ bridge: null, config: { host: '' } });
  t.after(() => world.close());
  assert.equal(world.fake.connectionStatus.connected, false);
  assert.match(world.fake.connectionStatus.message.en, /No iZone bridge found/);
  const error = failed(await world.fake.action('check'));
  assert.match(error.en, /enter its IP address/);
  assert.equal(world.fake.scans.length, 2, 'the check searches again');
});

test('an invalid address: said in the status, nothing read', async (t) => {
  const world = await createWorld({ bridge: null, config: { host: 'http://300.1.1.1' } });
  t.after(() => world.close());
  assert.match(world.fake.connectionStatus.message.en, /not valid/);
  assert.deepEqual(world.fake.scans, []);
});

test('check: the report of a bridge that answers', async (t) => {
  const world = await createdWorld(t, { fixture: 'v2-three-zones' });
  const ack = await world.fake.action('check');
  assert.equal(ack.success, true);
  assert.match(ack.data?.message?.en ?? JSON.stringify(ack), /3 zone\(s\).*API V2.*filter/);
});

test('scene action: every zone in one mode, the open/close zones left out of auto', async (t) => {
  const world = await createdWorld(t);
  let ack = await world.fake.sceneAction('set_all_zones', { mode: 'close' });
  assert.equal(ack.success, true, JSON.stringify(ack));
  assert.deepEqual(ack.data.outputs, { zones: 8 });
  // Zones 1, 2 and 8 were closed already.
  assert.equal(world.bridge.commands.length, 5);
  ack = await world.fake.sceneAction('set_all_zones', { mode: 'auto' });
  assert.deepEqual(ack.data.outputs, { zones: 5 });
  failed(await world.fake.sceneAction('set_all_zones', { mode: 'cool' }));
  world.bridge.online = false;
  failed(await world.fake.sceneAction('set_all_zones', { mode: 'open' }));
});

test('a reconnection of Gladys sends the states and the status again', async (t) => {
  const world = await createdWorld(t);
  const before = world.fake.states.length;
  await world.fake.configUpdated({
    language: 'en',
    allow_control: true,
    host: world.bridge.address,
  });
  await world.hub.idle();
  assert.ok(world.fake.states.length > before);
});
