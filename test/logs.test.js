// -----------------------------------------------------------------------------
// What the container writes at the default level (info): the life of the bridge
// and of Gladys, never one line per reading, and a repeated failure once.
// Also: the hub reads the bridge by its own timer, without onPoll.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GladysApiError } from '@gladysassistant/integration-sdk';
import { SYSTEM_KEYS, ZONE_KEYS } from '../src/devices.js';
import { createdWorld } from './helpers/world.js';

/** Everything the logger writes on stdout and stderr while `fn` runs, at `level`. */
async function capture(t, fn, level = 'info') {
  const lines = [];
  const previous = process.env.LOG_LEVEL;
  process.env.LOG_LEVEL = level;
  const original = { stdout: process.stdout.write, stderr: process.stderr.write };
  const writer = (stream) =>
    function write(chunk, ...rest) {
      const text = String(chunk);
      if (/^\[\d{4}-/.test(text)) {
        lines.push(...text.split('\n').filter(Boolean));
        return true;
      }
      return original[stream].call(process[stream], chunk, ...rest);
    };
  const stdout = t.mock.method(process.stdout, 'write', writer('stdout'));
  const stderr = t.mock.method(process.stderr, 'write', writer('stderr'));
  try {
    await fn();
  } finally {
    stdout.mock.restore();
    stderr.mock.restore();
    process.env.LOG_LEVEL = previous;
  }
  return lines;
}

test('logs: normal reads, with changes, write nothing at the info level', async (t) => {
  const world = await createdWorld(t);
  const lines = await capture(t, async () => {
    for (const temp of ['19.4', '19.6', '19.8', '19.8']) {
      world.bridge.system.Temp = temp;
      world.bridge.zone(2).Temp = Number(temp);
      await world.hub.refresh();
    }
    world.bridge.failNext = 1;
    await world.hub.refresh();
  });
  assert.equal(world.state(world.system().feature(SYSTEM_KEYS.RETURN)), 19.8);
  assert.equal(world.state(world.zone(2).feature(ZONE_KEYS.TEMPERATURE)), 19.8);
  assert.deepEqual(lines, []);
});

test('logs: a command from the user is one line, without the address', async (t) => {
  const world = await createdWorld(t);
  const device = world.device(world.zone(2).device);
  const lines = await capture(t, () =>
    world.fake.setValue(device, { external_id: world.zone(2).feature(ZONE_KEYS.TARGET) }, 21.5),
  );
  assert.equal(lines.length, 1, lines.join('\n'));
  assert.match(lines[0], /\[INFO\].*Zone 33: setpoint set to 21\.5 °C/);
  assert.doesNotMatch(lines[0], /127\.0\.0\.1/);
});

test('logs: Gladys refusing the states is said once, and its return once', async (t) => {
  const world = await createdWorld(t);
  const refusal = t.mock.method(world.gladys, 'publishChangedStates', async () => {
    throw new GladysApiError(503, 'SERVICE_UNAVAILABLE', 'Gladys is restarting');
  });
  const failing = await capture(t, async () => {
    for (const temp of ['20.0', '20.2', '20.4']) {
      world.bridge.system.Temp = temp;
      await world.hub.refresh();
    }
  });
  assert.equal(failing.length, 1, failing.join('\n'));
  assert.match(failing[0], /\[WARN\].*Gladys does not take the iZone updates/);
  refusal.mock.restore();
  const back = await capture(t, async () => {
    await world.hub.refresh();
    await world.hub.refresh();
  });
  assert.equal(back.length, 1, back.join('\n'));
  assert.match(back[0], /\[INFO\].*Gladys takes the iZone updates again/);
});

test('logs: the bridge going away and coming back is one line each way', async (t) => {
  const world = await createdWorld(t);
  world.bridge.online = false;
  const away = await capture(t, async () => {
    for (let read = 0; read < 6; read += 1) {
      await world.hub.refresh();
    }
    await world.hub.idle();
  });
  // The outage, and the alarm it raises.
  assert.equal(away.length, 2, away.join('\n'));
  assert.match(away[0], /\[INFO\].*The iZone bridge no longer answers at 127\.0\.0\.1/);
  assert.match(away[1], /\[INFO\].*Alert: The bridge does not answer/);
  world.bridge.online = true;
  const back = await capture(t, () => world.hub.refresh());
  assert.equal(back.length, 1, back.join('\n'));
  assert.match(back[0], /\[INFO\].*answers again/);
});

test('polling: the hub reads by its own timer, without any onPoll', async (t) => {
  const world = await createdWorld(t, { timers: true });
  t.mock.timers.enable({ apis: ['setInterval'] });
  // The timer started before the mock: start it again under the mock.
  world.hub.startTimer();
  const reads = t.mock.method(world.hub, 'read');
  world.clock.advance(30_000);
  t.mock.timers.tick(29_000);
  await world.hub.idle();
  assert.equal(reads.mock.callCount(), 0, 'not before the interval (30 s by default)');
  t.mock.timers.tick(1_000);
  await world.hub.idle();
  assert.equal(reads.mock.callCount(), 1);
});

test('polling: the fallback onPoll skips a bridge read less than half a period ago', async (t) => {
  const world = await createdWorld(t);
  const reads = t.mock.method(world.hub, 'read');
  const device = world.fake.discoveredDevices[1];
  assert.deepEqual(await world.fake.poll(device), { success: true });
  assert.equal(reads.mock.callCount(), 0);
  world.clock.advance(16_000);
  await world.fake.poll(device);
  assert.equal(reads.mock.callCount(), 1);
});
