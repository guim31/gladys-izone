// -----------------------------------------------------------------------------
// Consistency checks between `gladys-assistant-integration.json` and the code.
// The manifest is validated by the store indexer, but nothing there can know
// which handlers the code actually registers — these tests keep both in sync.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DEFAULT_CONFIG, LANGUAGES, POLL_INTERVALS } from '../src/config.js';
import { TRIGGERS } from '../src/hub.js';
import { DISCOVERY_PORT } from '../src/izone/discovery.js';
import { SCENE_ACTIONS, ZONE_MODE_VALUES } from '../src/scenes.js';
import { ALERT_KINDS } from '../src/texts.js';
import { WIDGETS } from '../src/widgets.js';
import { createdWorld } from './helpers/world.js';

const manifest = JSON.parse(
  await readFile(new URL('../gladys-assistant-integration.json', import.meta.url), 'utf8'),
);
const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));

const allFields = [
  ...(manifest.config_schema ?? []),
  ...[
    ...(manifest.actions ?? []),
    ...(manifest.scene_triggers ?? []),
    ...(manifest.scene_actions ?? []),
  ].flatMap((item) => item.fields ?? []),
  ...(manifest.widgets ?? []).flatMap((widget) => widget.settings ?? []),
];

const keysOf = (list) => (list ?? []).map((entry) => entry.key);

function minGladysVersion() {
  const match = manifest.gladys_version.match(/>=\s*(\d+)\.(\d+)\.(\d+)/);
  assert.ok(match, 'gladys_version must declare a minimum version');
  return match.slice(1).map(Number);
}

function isAtLeast(version, required) {
  for (let i = 0; i < required.length; i += 1) {
    if (version[i] !== required[i]) {
      return version[i] > required[i];
    }
  }
  return true;
}

test('identity: name, image, cover, local transport, category, discovery', () => {
  assert.equal(manifest.name, 'iZone');
  assert.equal(manifest.type, 'device');
  assert.match(manifest.docker_image, /^ghcr\.io\/guim31\/gladys-izone:/);
  assert.equal(
    manifest.cover_image,
    'https://raw.githubusercontent.com/guim31/gladys-izone/main/cover.png',
  );
  assert.deepEqual(manifest.transports, ['local']);
  assert.deepEqual(manifest.categories, ['climate']);
  assert.deepEqual(manifest.network_discovery, [
    { type: 'udp-active-broadcast', ports: [DISCOVERY_PORT] },
  ]);
  // Mediated discovery, supported_options (text/select strings), feature
  // `step`: Gladys 5.2.0; widgets, scene triggers and actions: 5.1.0.
  assert.ok(isAtLeast(minGladysVersion(), [5, 2, 0]), manifest.gladys_version);
});

test('every manifest action has a handler that answers', async (t) => {
  const world = await createdWorld(t);
  assert.deepEqual(keysOf(manifest.actions), ['check']);
  for (const action of manifest.actions) {
    const ack = await world.fake.action(action.key, {});
    assert.equal(ack.success, true, `${action.key}: ${JSON.stringify(ack.error)}`);
  }
});

test('the select options are the values the code knows', () => {
  const options = (list, key) =>
    list.find((field) => field.key === key).options.map((o) => o.value);
  assert.deepEqual(options(manifest.config_schema, 'poll_interval'), POLL_INTERVALS.map(String));
  assert.deepEqual(options(manifest.config_schema, 'language'), LANGUAGES);
  assert.deepEqual(options(manifest.scene_actions[0].fields, 'mode'), ZONE_MODE_VALUES);
  assert.deepEqual(options(manifest.scene_triggers[0].fields, 'kind'), ALERT_KINDS);
  // Controlling the air conditioning is the point: on, with a switch to read only.
  assert.equal(DEFAULT_CONFIG.allow_control, true);
});

test('scene actions, widgets and triggers: declared ⇔ handled', () => {
  assert.deepEqual(keysOf(manifest.scene_actions).sort(), Object.keys(SCENE_ACTIONS).sort());
  assert.deepEqual(keysOf(manifest.widgets).sort(), Object.keys(WIDGETS).sort());
  for (const widget of Object.values(WIDGETS)) {
    assert.equal(typeof widget.get, 'function');
    assert.equal(typeof widget.action, 'function');
  }
  assert.deepEqual(keysOf(manifest.scene_triggers).sort(), Object.values(TRIGGERS).sort());
});

test('config_schema defaults stay consistent with DEFAULT_CONFIG', () => {
  for (const field of manifest.config_schema) {
    if (field.type === 'section') {
      assert.equal(field.default, undefined);
      assert.equal(field.required, undefined);
      assert.ok(!(field.key in DEFAULT_CONFIG));
      continue;
    }
    assert.equal(DEFAULT_CONFIG[field.key], field.default, `DEFAULT_CONFIG.${field.key}`);
  }
});

test('dynamic selects declare a source and no static options; placeholders are objects', () => {
  const dynamic = allFields.filter((field) => field.source !== undefined);
  for (const field of dynamic) {
    assert.equal(field.source, 'devices');
    assert.equal(field.options, undefined);
  }
  for (const field of allFields.filter((f) => f.placeholder !== undefined)) {
    assert.equal(typeof field.placeholder, 'object', field.key);
  }
  // A number field is rendered without `step`: integers only (none here).
  assert.deepEqual(
    allFields.filter((field) => field.type === 'number'),
    [],
  );
});

test('the manifest version is the package version, and the image is tagged with it', () => {
  assert.equal(manifest.version, pkg.version);
  assert.ok(manifest.docker_image.endsWith(`:${manifest.version}`));
});

test('the catalog description holds 10 to 100 characters per language', () => {
  for (const [lang, text] of Object.entries(manifest.description)) {
    assert.ok(text.length >= 10 && text.length <= 100, `description.${lang}: ${text.length}`);
  }
});
