// -----------------------------------------------------------------------------
// Every text Gladys shows exists in the four languages of its interface
// (English, French, German, Spanish): the manifest, the message tables of the
// code, the feature names, the mode labels and the documentation. German says
// "du", never the polite "Sie".
// -----------------------------------------------------------------------------

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { LANGUAGES } from '../src/config.js';
import { FAN_LABELS, MODE_LABELS, NAMES, ZONE_MODE_LABELS } from '../src/devices.js';
import {
  ALERT_KINDS,
  ALERT_LABELS,
  ALERT_TEXT,
  CHECK_TEXT,
  CONNECTION_TEXT,
  ERRORS,
  INIT_FAILED,
  NO_ALERT,
  POWER_SET,
  ZONES_SET,
  alertsSummary,
  checkMessage,
  outOfRange,
  render,
  zoneControlled,
} from '../src/texts.js';
import { TEXT } from '../src/widgets.js';

const manifest = JSON.parse(
  await readFile(new URL('../gladys-assistant-integration.json', import.meta.url), 'utf8'),
);

const LANGS = ['en', 'fr', 'de', 'es'];
const POLITE_GERMAN = /(?<!\p{L})(Sie|Ihr|Ihre|Ihren|Ihrem|Ihrer|Ihres)(?!\p{L})/u;

// Upper bounds, in characters: what the Gladys interface shows without cutting.
const MAX = {
  catalog: 100,
  widgetLabel: 30,
  label: 60,
  placeholder: 60,
  description: 300,
  message: 200,
  short: 24,
  featureName: 40,
};

const sorted = (keys) => [...keys].sort();

function problems(value, path, max) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return [`${path} must be a multi-language object`];
  }
  const found = [];
  if (JSON.stringify(sorted(Object.keys(value))) !== JSON.stringify(sorted(LANGS))) {
    found.push(`${path} has [${Object.keys(value)}], expected exactly [${LANGS}]`);
  }
  for (const [lang, text] of Object.entries(value)) {
    found.push(...textProblems(text, `${path}.${lang}`, lang, max));
  }
  return found;
}

function textProblems(text, path, lang, max) {
  if (typeof text !== 'string' || text.trim() === '') {
    return [`${path} is empty`];
  }
  const found = [];
  if (text.length > max) {
    found.push(`${path} has ${text.length} characters (${max} at most)`);
  }
  if (lang === 'de' && POLITE_GERMAN.test(text)) {
    found.push(`${path} uses the polite form: "${text}"`);
  }
  return found;
}

function manifestTexts(root) {
  const texts = [];
  const walk = (value, path, key) => {
    if (Array.isArray(value)) {
      value.forEach((item, index) => walk(item, `${path}[${index}]`, key));
      return;
    }
    if (!value || typeof value !== 'object') {
      return;
    }
    const isText =
      ['label', 'description', 'placeholder'].includes(key) ||
      Object.keys(value).some((child) => LANGS.includes(child));
    if (isText) {
      const max =
        path === 'manifest.description' || /^manifest\.widgets\[\d+\]\.description$/.test(path)
          ? MAX.catalog
          : /^manifest\.widgets\[\d+\]\.label$/.test(path)
            ? MAX.widgetLabel
            : (MAX[key] ?? MAX.label);
      texts.push({ path, value, max });
      return;
    }
    for (const [child, item] of Object.entries(value)) {
      walk(item, `${path}.${child}`, child);
    }
  };
  walk(root, 'manifest', null);
  return texts;
}

// Tables written one language at a time: same keys everywhere, no empty text.
function tableProblems(table, name, max, renderValue = (value) => value) {
  const found = [];
  if (JSON.stringify(sorted(Object.keys(table))) !== JSON.stringify(sorted(LANGS))) {
    found.push(`${name} has [${Object.keys(table)}], expected exactly [${LANGS}]`);
  }
  for (const lang of LANGS) {
    const entries = table[lang] ?? {};
    if (
      JSON.stringify(sorted(Object.keys(entries))) !== JSON.stringify(sorted(Object.keys(table.en)))
    ) {
      found.push(`${name}.${lang} does not have the keys of ${name}.en`);
    }
    for (const [key, value] of Object.entries(entries)) {
      found.push(...textProblems(renderValue(value), `${name}.${lang}.${key}`, lang, max));
    }
  }
  return found;
}

const SAMPLE_ALERT = { code: 'E05', host: '192.0.2.50' };

test('the configuration offers the four languages', () => {
  assert.deepEqual(LANGUAGES, LANGS);
  assert.deepEqual(Object.keys(NAMES), LANGS);
  assert.deepEqual(Object.keys(MODE_LABELS), LANGS);
  assert.deepEqual(Object.keys(FAN_LABELS), LANGS);
  assert.deepEqual(Object.keys(ZONE_MODE_LABELS), LANGS);
});

test('every text of the manifest is in English, French, German and Spanish', () => {
  const texts = manifestTexts(manifest);
  assert.ok(texts.length >= 40, `only ${texts.length} texts found in the manifest`);
  const found = texts.flatMap(({ path, value, max }) => problems(value, path, max));
  assert.deepEqual(found, []);
});

test('every message table of the code has the four languages', () => {
  const found = [
    ...problems(INIT_FAILED, 'INIT_FAILED', MAX.message),
    ...problems(NO_ALERT, 'NO_ALERT', MAX.short),
    ...Object.entries(CONNECTION_TEXT).flatMap(([key, value]) =>
      problems(value, `CONNECTION_TEXT.${key}`, MAX.message),
    ),
    ...Object.entries(ERRORS).flatMap(([key, value]) =>
      problems(value, `ERRORS.${key}`, MAX.message),
    ),
    ...Object.entries(TEXT).flatMap(([key, value]) =>
      problems(value, `TEXT.${key}`, key === 'waiting' ? MAX.message : MAX.short),
    ),
    ...problems(outOfRange(15, 30), 'outOfRange', MAX.message),
    ...problems(zoneControlled('Schlafzimmer (iZone)'), 'zoneControlled', MAX.message),
    ...problems(render(ZONES_SET, 6, 'auto'), 'ZONES_SET', MAX.message),
    ...problems(render(POWER_SET, true), 'POWER_SET on', MAX.message),
    ...problems(render(POWER_SET, false), 'POWER_SET off', MAX.message),
  ];
  assert.deepEqual(found, []);
});

test('the feature names, mode labels and alerts exist in every language', () => {
  assert.deepEqual(tableProblems(NAMES, 'NAMES', MAX.featureName), []);
  assert.deepEqual(tableProblems(MODE_LABELS, 'MODE_LABELS', MAX.short), []);
  assert.deepEqual(tableProblems(FAN_LABELS, 'FAN_LABELS', MAX.short), []);
  assert.deepEqual(tableProblems(ZONE_MODE_LABELS, 'ZONE_MODE_LABELS', MAX.short), []);
  assert.deepEqual(tableProblems(ALERT_LABELS, 'ALERT_LABELS', MAX.label), []);
  const alert = (value) => value(SAMPLE_ALERT);
  assert.deepEqual(tableProblems(ALERT_TEXT, 'ALERT_TEXT', MAX.label * 2, alert), []);
  for (const lang of LANGS) {
    assert.deepEqual(Object.keys(ALERT_TEXT[lang]), ALERT_KINDS);
    assert.ok(alertsSummary([], lang).length > 0);
  }
  const call2 = (value) =>
    typeof value === 'function' ? value('iZone 000000123', '192.0.2.50', 8) : value;
  assert.deepEqual(tableProblems(CHECK_TEXT, 'CHECK_TEXT', MAX.message, call2), []);
  const report = checkMessage({
    host: '192.0.2.50',
    invalidHost: false,
    reachable: true,
    name: 'iZone 000000123',
    zones: 8,
    api: 'v2',
    alerts: [{ kind: 'ac_error', ...SAMPLE_ALERT }],
    allowControl: false,
  });
  assert.deepEqual(problems(report, 'checkMessage', 400), []);
});

test('the trigger options are the alert kinds, the action options the zone modes, same labels', () => {
  const field = manifest.scene_triggers[0].fields.find((candidate) => candidate.key === 'kind');
  assert.deepEqual(
    field.options.map((option) => option.value),
    ALERT_KINDS,
  );
  for (const option of field.options) {
    for (const lang of LANGS) {
      assert.equal(option.label[lang], ALERT_LABELS[lang][option.value]);
    }
  }
  for (const option of manifest.scene_actions[0].fields[0].options) {
    for (const lang of LANGS) {
      assert.equal(option.label[lang], ZONE_MODE_LABELS[lang][option.value]);
    }
  }
});

test('the guard catches a missing language, an empty text and the polite German form', () => {
  assert.equal(problems({ en: 'Mode', fr: 'Mode', de: 'Modus' }, 'x', 60).length, 1);
  assert.equal(problems({ en: 'Mode', fr: 'Mode', de: '', es: 'Modo' }, 'x', 60).length, 1);
  assert.equal(problems({ en: 'a', fr: 'a', de: 'a'.repeat(61), es: 'a' }, 'x', 60).length, 1);
  for (const polite of ['Wählen Sie', 'Ihr Gerät', 'Ihre IP', 'mit Ihrem']) {
    assert.equal(problems({ en: 'a', fr: 'a', de: polite, es: 'a' }, 'x', 60).length, 1, polite);
  }
  assert.deepEqual(
    problems({ en: 'a', fr: 'a', de: 'Siebenschläfer, ihre', es: 'a' }, 'x', 60),
    [],
  );
});

// --- Documentation -------------------------------------------------------------

const docs = Object.fromEntries(
  await Promise.all(
    LANGS.map(async (lang) => [
      lang,
      await readFile(new URL(`../docs/${lang}.md`, import.meta.url), 'utf8'),
    ]),
  ),
);

const headings = (markdown) =>
  markdown
    .split('\n')
    .filter((line) => /^#{1,3} /.test(line))
    .map((line) => line.match(/^#+/)[0].length);

test('the four documentation files exist, with the same sections', () => {
  for (const lang of LANGS) {
    assert.ok(docs[lang].length >= 300, `docs/${lang}.md is too short for the store`);
    assert.deepEqual(headings(docs[lang]), headings(docs.en), `docs/${lang}.md sections`);
  }
  assert.ok(headings(docs.en).length >= 8);
});

test('the documentation names every feature, alarm, trigger, action and widget', () => {
  for (const lang of LANGS) {
    const doc = docs[lang];
    for (const item of [
      ...manifest.scene_triggers,
      ...manifest.scene_actions,
      ...manifest.actions,
      ...manifest.widgets,
      ...manifest.config_schema.filter((field) => field.type !== 'section'),
      ...manifest.widgets.flatMap((widget) => widget.settings),
    ]) {
      assert.ok(doc.includes(item.label[lang]), `docs/${lang}.md: "${item.label[lang]}"`);
    }
    for (const [key, name] of Object.entries(NAMES[lang])) {
      assert.ok(doc.includes(name), `docs/${lang}.md: feature "${key}" (${name})`);
    }
    for (const label of [
      ...Object.values(MODE_LABELS[lang]),
      ...Object.values(FAN_LABELS[lang]),
      ...Object.values(ZONE_MODE_LABELS[lang]),
      ...Object.values(ALERT_LABELS[lang]),
    ]) {
      assert.ok(doc.includes(label), `docs/${lang}.md: "${label}"`);
    }
  }
});

test('the German documentation says "du"', () => {
  const polite = docs.de
    .split('\n')
    .filter((line) => !line.startsWith('`') && POLITE_GERMAN.test(line));
  assert.deepEqual(polite, []);
});

test('the documentation says it was developed without the hardware, and who is not behind it', () => {
  assert.match(docs.en, /Developed without the hardware: feedback welcome/);
  for (const lang of LANGS) {
    assert.match(docs[lang], /github\.com\/guim31\/gladys-izone\/issues/);
    assert.match(docs[lang], /iZone/);
  }
});
