// -----------------------------------------------------------------------------
// The `overview` widget: content valid for the core (validateWidgetContent and
// the budget), the names given in Gladys, the alerts, the buttons and their
// actions.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import { createWorld, createdWorld } from './helpers/world.js';

const content = async (world, options = {}) => {
  const ack = await world.fake.widgetGet('overview', options);
  assert.equal(ack.success, true, JSON.stringify(ack.error));
  assert.deepEqual(validateWidgetContent(ack.data.content), []);
  const { components } = ack.data.content;
  assert.ok(components.length <= 8, 'budget: 8 components');
  assert.ok(components.filter((c) => c.type === 'text').length <= 2, 'budget: 2 texts');
  for (const status of components.filter((c) => c.type === 'status')) {
    assert.ok(status.items.length <= 10, 'budget: 10 rows per status');
  }
  return components;
};

const rows = (components) =>
  components.filter((c) => c.type === 'status').flatMap((status) => status.items);

test('widget: the unit and every zone, the name given in Gladys', async (t) => {
  const world = await createdWorld(t);
  const renamed = world.gladys.devices.find(
    (device) => device.external_id === world.zone(4).device,
  );
  renamed.name = 'Chambre';
  const components = await content(world, { language: 'fr' });
  assert.deepEqual(components[0], {
    type: 'text',
    variant: 'caption',
    text: 'iZone 000000123 · Froid · 23,9 °C → 21,0 °C · ventilation auto',
  });
  const items = rows(components);
  assert.equal(items.length, 8, 'every zone');
  assert.deepEqual(items[2], {
    label: 'Zone 33 (iZone)',
    icon: 'thermometer',
    value: '24,1 °C → 23,0 °C · Auto (température)',
    color: 'info',
  });
  assert.equal(items[0].value, 'Fermée', 'a closed zone: no temperature');
  assert.equal(items[0].color, 'neutral');
  assert.equal(items[4].label, 'Chambre');
  assert.equal(items[5].value, 'Ouverte');
  // The power button, shown by default; the zone buttons, not.
  const buttons = components.filter((c) => c.type === 'button');
  assert.deepEqual(
    buttons.map((button) => button.action.key),
    ['power_off'],
  );
});

test('widget: the buttons, their actions, their settings', async (t) => {
  const world = await createdWorld(t);
  const settings = { show_zone_buttons: true };
  let buttons = (await content(world, { settings })).filter((c) => c.type === 'button');
  assert.deepEqual(
    buttons.map((button) => button.action.key),
    ['power_off', 'all_open', 'all_close', 'all_auto'],
  );
  let ack = await world.fake.widgetAction('overview', 'power_off');
  assert.equal(ack.success, true, JSON.stringify(ack));
  assert.equal(ack.data.message.fr, 'Climatisation éteinte.');
  ack = await world.fake.widgetAction('overview', 'all_close');
  assert.equal(ack.data.message.en, '8 zone(s) set to Closed.');
  buttons = (await content(world, { settings })).filter((c) => c.type === 'button');
  assert.equal(buttons[0].action.key, 'power_on');
  assert.equal(buttons[2].icon, 'check-circle', 'every zone closed');
  const hidden = await content(world, { settings: { show_power_button: false } });
  assert.equal(hidden.filter((c) => c.type === 'button').length, 0);
  assert.equal((await world.fake.widgetAction('overview', 'all_cool')).success, false);
});

test('widget: fourteen zones, the last row counts the ones not shown', async (t) => {
  const world = await createdWorld(t);
  const zones = world.hub.data.zones;
  for (let index = 8; index < 14; index += 1) {
    zones.push({ ...zones[0], index, name: `Zone ${index + 1}` });
  }
  const components = await content(world, { settings: { show_zone_buttons: true } });
  const items = rows(components);
  assert.equal(items.length, 10);
  assert.deepEqual(items[9], {
    label: 'Other zones',
    icon: 'more-horizontal',
    value: '5',
    color: 'neutral',
  });
  assert.equal(components.length, 6);
});

test('widget: alerts, a bridge gone, a bridge never read', async (t) => {
  const world = await createdWorld(t, { fixture: 'v2-three-zones' });
  let components = await content(world);
  assert.match(components.find((c) => c.variant === 'body').text, /filter/);
  const hidden = await content(world, { settings: { show_alerts: false } });
  assert.equal(hidden.filter((c) => c.variant === 'body').length, 0);
  world.bridge.online = false;
  for (let read = 0; read < 3; read += 1) {
    await world.hub.refresh();
  }
  components = await content(world);
  assert.equal(components[0].text, 'iZone 000045678 · not answering');
  world.bridge.online = true;
  await world.hub.refresh();
  world.bridge.system.SysOn = 0;
  await world.hub.refresh();
  assert.equal((await content(world)).at(0).text, 'iZone 000045678 · Off');
  world.bridge.online = false;
  for (let read = 0; read < 3; read += 1) {
    await world.hub.refresh();
  }
  components = await content(world);
  assert.equal(rows(components).length, 0);
  assert.equal(components.filter((c) => c.type === 'button').length, 0);

  const empty = await createWorld({ bridge: null, config: { host: '' } });
  t.after(() => empty.close());
  const waiting = await content(empty);
  assert.match(waiting[0].text, /not answered yet/);
});
