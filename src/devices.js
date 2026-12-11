// -----------------------------------------------------------------------------
// The Gladys devices of an iZone system, and their states.
//
// - One device for the system (the air conditioner and its bridge): on/off,
//   mode, setpoint, fan speed (the `air-conditioning` features of Gladys),
//   return air and supply air temperatures, and the alerts (filter, unit
//   fault, bridge not answering) as a text.
// - One device per zone: its mode (open / closed / auto, a `text/select`),
//   and for a temperature-controlled zone its setpoint and temperature.
//
// Mode mapping (iZone SysMode → AC_MODE of Gladys): auto 0, cool 1, heat 2,
// dry 3, vent 4 (fan). Fan (SysFan → AC_FAN_SPEED): auto 0, low 1, med 3,
// high 5, top 7 (turbo).
//
// The unit setpoint: who sets it depends on the "RAS" setting of the system
// (python-izone, `control_setpoint_owner`). With the return air sensor of the
// unit, or the unit chosen as master, it is the unit setpoint; when a zone
// controls the unit (RAS "zones", or "master" on a zone), it is the setpoint
// of that zone, and the unit setpoint of the bridge means nothing.
// -----------------------------------------------------------------------------

export const SYSTEM_TYPE = 'system';
export const ZONE_TYPE = 'zone';

// Feature keys: part of the external ids, permanent.
export const SYSTEM_KEYS = {
  POWER: 'power',
  MODE: 'mode',
  TARGET: 'target',
  FAN: 'fan',
  RETURN: 'return-temperature',
  SUPPLY: 'supply-temperature',
  ALERTS: 'alerts',
};
export const ZONE_KEYS = { MODE: 'mode', TARGET: 'target', TEMPERATURE: 'temperature' };

// Gladys AC_MODE and AC_FAN_SPEED (server/utils/constants.js, not exported by the SDK).
export const AC_MODE = { auto: 0, cool: 1, heat: 2, dry: 3, vent: 4 };
export const AC_FAN = { auto: 0, low: 1, med: 3, high: 5, top: 7 };
const keyOf = (table, value) => Object.keys(table).find((key) => table[key] === value);
export const modeOfValue = (value) => keyOf(AC_MODE, value);
export const fanOfValue = (value) => keyOf(AC_FAN, value);

// Setpoints: 15-30 °C unless the economy lock narrows them (EcoMin, EcoMax),
// in steps of 0.5 °C (python-izone).
export const SETPOINT_RANGE = { min: 15, max: 30 };
export const SETPOINT_STEP = 0.5;
export const SENSOR_RANGE = { min: -20, max: 60 };
export const SUPPLY_RANGE = { min: -20, max: 80 };

export const NAMES = {
  en: {
    power: 'On/off',
    mode: 'Mode',
    target: 'Setpoint',
    fan: 'Fan speed',
    returnTemp: 'Return air temperature',
    supplyTemp: 'Supply air temperature',
    alerts: 'Alerts',
    zoneMode: 'Zone mode',
    temperature: 'Temperature',
  },
  fr: {
    power: 'Marche/arrêt',
    mode: 'Mode',
    target: 'Consigne',
    fan: 'Ventilation',
    returnTemp: "Température d'air repris",
    supplyTemp: 'Température de soufflage',
    alerts: 'Alertes',
    zoneMode: 'Mode de la zone',
    temperature: 'Température',
  },
  de: {
    power: 'Ein/Aus',
    mode: 'Modus',
    target: 'Solltemperatur',
    fan: 'Lüfterstufe',
    returnTemp: 'Rücklufttemperatur',
    supplyTemp: 'Zulufttemperatur',
    alerts: 'Warnungen',
    zoneMode: 'Zonenmodus',
    temperature: 'Temperatur',
  },
  es: {
    power: 'Encendido/apagado',
    mode: 'Modo',
    target: 'Consigna',
    fan: 'Velocidad del ventilador',
    returnTemp: 'Temperatura del aire de retorno',
    supplyTemp: 'Temperatura de impulsión',
    alerts: 'Alertas',
    zoneMode: 'Modo de la zona',
    temperature: 'Temperatura',
  },
};

export const MODE_LABELS = {
  en: { auto: 'Auto', cool: 'Cool', heat: 'Heat', dry: 'Dry', vent: 'Fan' },
  fr: { auto: 'Auto', cool: 'Froid', heat: 'Chaud', dry: 'Déshumidification', vent: 'Ventilation' },
  de: { auto: 'Auto', cool: 'Kühlen', heat: 'Heizen', dry: 'Entfeuchten', vent: 'Lüften' },
  es: { auto: 'Auto', cool: 'Frío', heat: 'Calor', dry: 'Deshumidificación', vent: 'Ventilación' },
};

export const FAN_LABELS = {
  en: { auto: 'Auto', low: 'Low', med: 'Medium', high: 'High', top: 'Top' },
  fr: { auto: 'Auto', low: 'Basse', med: 'Moyenne', high: 'Haute', top: 'Maximale' },
  de: { auto: 'Auto', low: 'Niedrig', med: 'Mittel', high: 'Hoch', top: 'Maximal' },
  es: { auto: 'Auto', low: 'Baja', med: 'Media', high: 'Alta', top: 'Máxima' },
};

// Values of the zone select, of the scene action and of the widget buttons (permanent).
export const ZONE_MODE_LABELS = {
  en: { open: 'Open', close: 'Closed', auto: 'Auto (temperature)' },
  fr: { open: 'Ouverte', close: 'Fermée', auto: 'Auto (température)' },
  de: { open: 'Offen', close: 'Geschlossen', auto: 'Auto (Temperatur)' },
  es: { open: 'Abierta', close: 'Cerrada', auto: 'Auto (temperatura)' },
};

const table = (tables, language) => tables[language] ?? tables.en;
export const namesFor = (language) => table(NAMES, language);
export const modeLabel = (mode, language) => table(MODE_LABELS, language)[mode] ?? '?';
export const fanLabel = (fan, language) => table(FAN_LABELS, language)[fan] ?? '?';
export const zoneModeLabel = (mode, language) => table(ZONE_MODE_LABELS, language)[mode] ?? '?';

export const systemIds = (gladys, uid) => gladys.externalIds(SYSTEM_TYPE, uid);
// Zones are numbered 1 to 14, as on the touch screen and in the V1 commands.
export const zoneIds = (gladys, uid, index) => gladys.externalIds(ZONE_TYPE, `${uid}-${index + 1}`);

export const systemLabel = (system) => `iZone ${system.uid}`;
export const zoneLabel = (zone) => zone.name || `Zone ${zone.index + 1}`;

/** The fan speeds the system accepts, in the order of the touch screen. */
export function fanSpeedsOf(system, speedsByType) {
  return speedsByType[system.fanAuto] ?? speedsByType.unknown;
}

/** The setpoint range the system accepts now (economy lock). */
export function setpointRange(system) {
  if (system.ecoLock && system.ecoMin > 0 && system.ecoMax > system.ecoMin) {
    return { min: system.ecoMin, max: system.ecoMax };
  }
  return { ...SETPOINT_RANGE };
}

/** A reading of 0 means "no sensor" on the bridge (python-izone reads it as None). */
const reading = (value) => (typeof value === 'number' && value !== 0 ? value : null);

/**
 * Who sets the unit target: 'unit', a zone of `zones`, or null (python-izone
 * `control_setpoint_owner`). CtrlZone is a zone index (0-based); 15, or a
 * number past the zones in "master", is the unit itself. A temperature zone
 * without a sensor forces the control by the unit.
 */
export function controlOwner(system, zones) {
  const ctrl = system.ctrlZone;
  if (
    system.ras === 'RAS' ||
    ctrl === 15 ||
    (system.ras === 'master' && ctrl !== null && ctrl > system.zoneCount) ||
    zones.some((zone) => zone.type === 'auto' && reading(zone.temp) === null)
  ) {
    return 'unit';
  }
  return zones.find((zone) => zone.index === ctrl) ?? null;
}

/** The setpoint the unit works to, whoever sets it, or null. */
export function unitTarget(system, zones) {
  const owner = controlOwner(system, zones);
  if (owner === 'unit') {
    return reading(system.setpoint);
  }
  return owner?.type === 'auto' ? reading(owner.setpoint) : null;
}

const base = (ids, key, name, fields) => ({
  name,
  external_id: ids.feature(key),
  selector: ids.feature(key),
  read_only: true,
  has_feedback: false,
  ...fields,
});

/**
 * The discovered device of the system.
 * @param {object} gladys
 * @param {{ system: object }} state the model read by src/izone/client.js
 * @param {{ language: string, host: string, fanSpeeds: string[] }} options
 */
export function buildSystemDevice(gladys, { system }, { language, host, fanSpeeds }) {
  const ids = systemIds(gladys, system.uid);
  const names = namesFor(language);
  const feature = (key, name, fields) => base(ids, key, name, fields);
  const writable = { read_only: false, has_feedback: true };
  return {
    name: systemLabel(system),
    external_id: ids.device,
    selector: ids.device,
    model: system.sysType ? `iZone ${system.sysType}` : 'iZone',
    should_poll: false,
    params: [
      { name: 'BRIDGE_ID', value: system.uid },
      ...(host ? [{ name: 'HOST', value: host }] : []),
    ],
    features: [
      feature(SYSTEM_KEYS.POWER, names.power, {
        category: 'air-conditioning',
        type: 'binary',
        min: 0,
        max: 1,
        ...writable,
      }),
      feature(SYSTEM_KEYS.MODE, names.mode, {
        category: 'air-conditioning',
        type: 'mode',
        min: 0,
        max: 4,
        ...writable,
        supported_options: ['auto', 'cool', 'heat', 'dry', 'vent'].map((mode, order) => ({
          value: AC_MODE[mode],
          label: modeLabel(mode, language),
          sort_order: order,
        })),
      }),
      feature(SYSTEM_KEYS.TARGET, names.target, {
        category: 'air-conditioning',
        type: 'target-temperature',
        unit: 'celsius',
        min: SETPOINT_RANGE.min,
        max: SETPOINT_RANGE.max,
        step: SETPOINT_STEP,
        ...writable,
      }),
      feature(SYSTEM_KEYS.FAN, names.fan, {
        category: 'air-conditioning',
        type: 'fan-speed',
        min: 0,
        max: 7,
        ...writable,
        supported_options: fanSpeeds.map((fan, order) => ({
          value: AC_FAN[fan],
          label: fanLabel(fan, language),
          sort_order: order,
        })),
      }),
      feature(SYSTEM_KEYS.RETURN, names.returnTemp, {
        category: 'temperature-sensor',
        type: 'decimal',
        unit: 'celsius',
        min: SENSOR_RANGE.min,
        max: SENSOR_RANGE.max,
      }),
      feature(SYSTEM_KEYS.SUPPLY, names.supplyTemp, {
        category: 'temperature-sensor',
        type: 'decimal',
        unit: 'celsius',
        min: SUPPLY_RANGE.min,
        max: SUPPLY_RANGE.max,
      }),
      feature(SYSTEM_KEYS.ALERTS, names.alerts, {
        category: 'text',
        type: 'text',
        min: 0,
        max: 0,
      }),
    ],
  };
}

/** The zone modes a zone accepts: "auto" only with temperature control. */
export const zoneModesOf = (zone) =>
  zone.type === 'auto' ? ['open', 'close', 'auto'] : ['open', 'close'];

/** The discovered device of a zone. */
export function buildZoneDevice(gladys, { system }, zone, { language, host }) {
  const ids = zoneIds(gladys, system.uid, zone.index);
  const names = namesFor(language);
  const feature = (key, name, fields) => base(ids, key, name, fields);
  const features = [
    feature(ZONE_KEYS.MODE, names.zoneMode, {
      category: 'text',
      type: 'select',
      min: 0,
      max: 0,
      read_only: false,
      has_feedback: true,
      supported_options: zoneModesOf(zone).map((mode, order) => ({
        value: mode,
        label: zoneModeLabel(mode, language),
        sort_order: order,
      })),
    }),
  ];
  if (zone.type === 'auto') {
    features.push(
      feature(ZONE_KEYS.TARGET, names.target, {
        category: 'thermostat',
        type: 'target-temperature',
        unit: 'celsius',
        min: SETPOINT_RANGE.min,
        max: SETPOINT_RANGE.max,
        step: SETPOINT_STEP,
        read_only: false,
        has_feedback: true,
      }),
      feature(ZONE_KEYS.TEMPERATURE, names.temperature, {
        category: 'temperature-sensor',
        type: 'decimal',
        unit: 'celsius',
        min: SENSOR_RANGE.min,
        max: SENSOR_RANGE.max,
      }),
    );
  }
  return {
    name: `${zoneLabel(zone)} (iZone)`,
    external_id: ids.device,
    selector: ids.device,
    model: 'iZone zone',
    should_poll: false,
    params: [
      { name: 'BRIDGE_ID', value: system.uid },
      { name: 'ZONE', value: String(zone.index + 1) },
      ...(host ? [{ name: 'HOST', value: host }] : []),
    ],
    features,
  };
}

const state = (id, value) => ({ device_feature_external_id: id, state: value });

/** The states of the system device (the alerts text aside). Unknown values are left out. */
export function systemStates(gladys, { system, zones }) {
  const ids = systemIds(gladys, system.uid);
  const states = [state(ids.feature(SYSTEM_KEYS.POWER), system.on ? 1 : 0)];
  if (system.mode && AC_MODE[system.mode] !== undefined) {
    states.push(state(ids.feature(SYSTEM_KEYS.MODE), AC_MODE[system.mode]));
  }
  const target = unitTarget(system, zones);
  if (target !== null) {
    states.push(state(ids.feature(SYSTEM_KEYS.TARGET), target));
  }
  if (system.fan && AC_FAN[system.fan] !== undefined) {
    states.push(state(ids.feature(SYSTEM_KEYS.FAN), AC_FAN[system.fan]));
  }
  if (reading(system.temp) !== null) {
    states.push(state(ids.feature(SYSTEM_KEYS.RETURN), system.temp));
  }
  if (reading(system.supply) !== null) {
    states.push(state(ids.feature(SYSTEM_KEYS.SUPPLY), system.supply));
  }
  return states;
}

/** The states of a zone device. */
export function zoneStates(gladys, { system }, zone) {
  const ids = zoneIds(gladys, system.uid, zone.index);
  const states = [];
  if (zone.mode && zoneModesOf(zone).includes(zone.mode)) {
    // A text/select takes `text` (last_value_string), like a text/text.
    states.push({ device_feature_external_id: ids.feature(ZONE_KEYS.MODE), text: zone.mode });
  }
  if (zone.type === 'auto') {
    if (reading(zone.setpoint) !== null) {
      states.push(state(ids.feature(ZONE_KEYS.TARGET), zone.setpoint));
    }
    if (reading(zone.temp) !== null) {
      states.push(state(ids.feature(ZONE_KEYS.TEMPERATURE), zone.temp));
    }
  }
  return states;
}
