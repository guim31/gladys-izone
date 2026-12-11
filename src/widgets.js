// -----------------------------------------------------------------------------
// Dashboard widget (manifest `widgets`, Gladys 5.1+): `overview`.
//
// A Gladys device box shows one zone. A ducted system has up to fourteen
// zones: the widget shows the unit and every zone on one card, like the
// touch screen does (temperature → setpoint, open / closed / auto), the
// alerts, a button turning the unit on or off, and optional buttons putting
// every zone in one mode (only when control is allowed in the configuration).
//
// Budget (8 components, 2 texts, 1 status list of 10 rows, 4 buttons): the
// caption (the unit), the status list (the zones), the alerts text, four
// buttons. Every optional block has a setting to hide it.
// -----------------------------------------------------------------------------

import { WIDGET_COLORS } from '@gladysassistant/integration-sdk';
import { fanLabel, modeLabel, unitTarget, zoneModeLabel } from './devices.js';
import { WIDGET_KEY } from './hub.js';
import { ZONE_MODE_VALUES } from './scenes.js';
import { ActionFailure, ERRORS, POWER_SET, ZONES_SET, alertsSummary, render } from './texts.js';

export const TEXT = {
  waiting: {
    en: 'The iZone bridge has not answered yet.',
    fr: "Le pont iZone n'a pas encore répondu.",
    de: 'Die iZone-Bridge hat noch nicht geantwortet.',
    es: 'El puente iZone aún no ha respondido.',
  },
  unreachable: {
    en: 'not answering',
    fr: 'ne répond pas',
    de: 'antwortet nicht',
    es: 'no responde',
  },
  fan: { en: 'fan', fr: 'ventilation', de: 'Lüfter', es: 'ventilador' },
  otherZones: { en: 'Other zones', fr: 'Autres zones', de: 'Weitere Zonen', es: 'Otras zonas' },
  off: { en: 'Off', fr: 'Arrêt', de: 'Aus', es: 'Apagado' },
  turnOn: { en: 'Turn on', fr: 'Allumer', de: 'Einschalten', es: 'Encender' },
  turnOff: { en: 'Turn off', fr: 'Éteindre', de: 'Ausschalten', es: 'Apagar' },
  allPrefix: { en: 'All: ', fr: 'Toutes : ', de: 'Alle: ', es: 'Todas: ' },
};

const MAX_ROWS = 10;
const t = (text, language) => text[language] ?? text.en;

function message(text, language) {
  return {
    ttl_seconds: 120,
    components: [{ type: 'text', variant: 'body', text: t(text, language) }],
  };
}

/** A boolean widget setting (the core may hand it as a string). */
const enabled = (settings, key, fallback) => {
  const value = settings?.[key];
  if (value === true || value === 'true') {
    return true;
  }
  if (value === false || value === 'false') {
    return false;
  }
  return fallback;
};

const degrees = (value, language) =>
  `${value.toLocaleString(language, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} °C`;
const known = (value) => typeof value === 'number' && value !== 0;
const span = (current, target, language) => {
  if (known(current) && known(target)) {
    return `${degrees(current, language)} → ${degrees(target, language)}`;
  }
  if (known(current)) {
    return degrees(current, language);
  }
  return known(target) ? `→ ${degrees(target, language)}` : null;
};

/** The unit, on the caption line: "Cool · 23.9 °C → 21.0 °C · Auto", or "Off". */
function unitSummary(hub, language) {
  const { system, zones } = hub.data;
  if (!system.on) {
    return t(TEXT.off, language);
  }
  const parts = [];
  if (system.mode) {
    parts.push(modeLabel(system.mode, language));
  }
  const temps = span(system.temp, unitTarget(system, zones), language);
  if (temps) {
    parts.push(temps);
  }
  if (system.fan) {
    parts.push(`${t(TEXT.fan, language)} ${fanLabel(system.fan, language).toLowerCase()}`);
  }
  return parts.join(' · ');
}

function zoneRow(hub, zone, language) {
  const parts = [];
  const temps = zone.type === 'auto' ? span(zone.temp, zone.setpoint, language) : null;
  if (temps && zone.mode !== 'close') {
    parts.push(temps);
  }
  parts.push(zone.mode ? zoneModeLabel(zone.mode, language) : '—');
  return {
    label: hub.zoneName(zone).slice(0, 40),
    icon: zone.type === 'auto' ? 'thermometer' : 'wind',
    value: parts.join(' · ').slice(0, 40),
    color: zone.mode === 'close' ? WIDGET_COLORS.NEUTRAL : WIDGET_COLORS.INFO,
  };
}

async function get(hub, { settings, language = 'en' }) {
  if (!hub.data) {
    return message(TEXT.waiting, language);
  }
  const reachable = hub.reachable !== false;
  const caption = [
    hub.systemName(),
    reachable ? unitSummary(hub, language) : t(TEXT.unreachable, language),
  ];
  const components = [{ type: 'text', variant: 'caption', text: caption.join(' · ').slice(0, 80) }];

  if (reachable && hub.data.zones.length > 0) {
    // One status list per widget, ten rows: past ten zones, the last row counts the others.
    const zones = hub.data.zones;
    const shown = zones.length > MAX_ROWS ? zones.slice(0, MAX_ROWS - 1) : zones;
    const items = shown.map((zone) => zoneRow(hub, zone, language));
    if (shown.length < zones.length) {
      items.push({
        label: t(TEXT.otherZones, language),
        icon: 'more-horizontal',
        value: String(zones.length - shown.length),
        color: WIDGET_COLORS.NEUTRAL,
      });
    }
    components.push({ type: 'status', items });
  }

  const alerts = hub.activeAlerts();
  if (alerts.length > 0 && enabled(settings, 'show_alerts', true)) {
    components.push({ type: 'text', variant: 'body', text: alertsSummary(alerts, language, 200) });
  }

  if (hub.config.allowControl && reachable) {
    if (enabled(settings, 'show_power_button', true)) {
      const on = hub.data.system.on;
      components.push({
        type: 'button',
        label: t(on ? TEXT.turnOff : TEXT.turnOn, language),
        icon: 'power',
        style: 'secondary',
        action: { key: on ? 'power_off' : 'power_on' },
      });
    }
    if (enabled(settings, 'show_zone_buttons', false)) {
      const modes = hub.data.zones.map((zone) => zone.mode);
      for (const mode of ZONE_MODE_VALUES) {
        const concerned = hub.data.zones.filter((zone) => mode !== 'auto' || zone.type === 'auto');
        if (concerned.length === 0) {
          continue;
        }
        const current = concerned.every((zone) => zone.mode === mode) && modes.length > 0;
        components.push({
          type: 'button',
          label: `${t(TEXT.allPrefix, language)}${zoneModeLabel(mode, language)}`.slice(0, 40),
          // The primary style does not show in dark mode (#3153): the icon says it.
          icon: current
            ? 'check-circle'
            : { open: 'unlock', close: 'lock', auto: 'thermometer' }[mode],
          style: 'secondary',
          // Every zone of the house from one tap: the dashboard asks first.
          action: { key: `all_${mode}`, confirm: true },
        });
      }
    }
  }
  return { ttl_seconds: 60, components };
}

async function action(hub, { actionKey }) {
  if (actionKey === 'power_on' || actionKey === 'power_off') {
    const on = actionKey === 'power_on';
    await hub.setPower(on);
    return { message: render(POWER_SET, on) };
  }
  const mode = typeof actionKey === 'string' ? actionKey.replace(/^all_/, '') : '';
  if (!actionKey?.startsWith?.('all_') || !ZONE_MODE_VALUES.includes(mode)) {
    throw new ActionFailure(ERRORS.invalidValue);
  }
  const count = await hub.setAllZones(mode);
  return { message: render(ZONES_SET, count, mode) };
}

export const WIDGETS = {
  [WIDGET_KEY]: { get, action },
};
