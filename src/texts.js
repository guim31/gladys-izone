// -----------------------------------------------------------------------------
// Texts the integration sends to Gladys outside the widget (src/widgets.js):
// connection status, errors of the commands, action reports, alerts. Four
// languages, the four of the Gladys interface; German says "du", Spanish
// "usted". test/i18n.test.js checks every table.
// -----------------------------------------------------------------------------

import { zoneModeLabel } from './devices.js';

/**
 * An error Gladys shows in red, in the user's language: the handlers throw it
 * for every failure, and only return real successes (shown in green).
 */
export class ActionFailure extends Error {
  constructor(text) {
    super(text.en);
    this.message = text;
  }
}

export const LANGS = ['en', 'fr', 'de', 'es'];

/** One multi-language text from a table of functions. */
export const render = (table, ...args) =>
  Object.fromEntries(Object.entries(table).map(([language, fn]) => [language, fn(...args)]));

export const INIT_FAILED = {
  en: 'Initialization failed, check the integration logs.',
  fr: "L'initialisation a échoué, consultez les logs de l'intégration.",
  de: 'Initialisierung fehlgeschlagen, sieh dir die Protokolle der Integration an.',
  es: 'La inicialización ha fallado, consulte los registros de la integración.',
};

// Shown by Gladys under the integration name when it is not connected.
export const CONNECTION_TEXT = {
  notFound: {
    en: 'No iZone bridge found on the network: enter its IP address in the configuration.',
    fr: 'Aucun pont iZone trouvé sur le réseau : saisissez son adresse IP dans la configuration.',
    de: 'Keine iZone-Bridge im Netzwerk gefunden: Gib ihre IP-Adresse in der Konfiguration ein.',
    es: 'No se ha encontrado ningún puente iZone en la red: introduzca su dirección IP en la configuración.',
  },
  invalidHost: {
    en: 'The address of the bridge is not valid: enter an IP address such as 192.168.1.20.',
    fr: "L'adresse du pont n'est pas valide : saisissez une adresse IP comme 192.168.1.20.",
    de: 'Die Adresse der Bridge ist ungültig: Gib eine IP-Adresse wie 192.168.1.20 ein.',
    es: 'La dirección del puente no es válida: introduzca una dirección IP como 192.168.1.20.',
  },
  noAnswer: {
    en: 'The iZone bridge does not answer. Check its IP address and its network cable.',
    fr: 'Le pont iZone ne répond pas. Vérifiez son adresse IP et son câble réseau.',
    de: 'Die iZone-Bridge antwortet nicht. Prüfe ihre IP-Adresse und ihr Netzwerkkabel.',
    es: 'El puente iZone no responde. Compruebe su dirección IP y su cable de red.',
  },
};

export const ERRORS = {
  controlDisabled: {
    en: 'Control is off: enable "Allow Gladys to control the air conditioning" in the configuration.',
    fr: 'Le pilotage est désactivé : activez « Autoriser Gladys à piloter la climatisation » dans la configuration.',
    de: 'Die Steuerung ist aus: Aktiviere „Gladys darf die Klimaanlage steuern“ in der Konfiguration.',
    es: 'El control está desactivado: active «Permitir que Gladys controle la climatización» en la configuración.',
  },
  noBridge: {
    en: 'The iZone bridge has not been read yet: check its address in the configuration.',
    fr: "Le pont iZone n'a pas encore été lu : vérifiez son adresse dans la configuration.",
    de: 'Die iZone-Bridge wurde noch nicht gelesen: Prüfe ihre Adresse in der Konfiguration.',
    es: 'El puente iZone aún no se ha leído: compruebe su dirección en la configuración.',
  },
  unknownDevice: {
    en: 'This device is not known to the iZone bridge.',
    fr: 'Cet appareil est inconnu du pont iZone.',
    de: 'Dieses Gerät ist der iZone-Bridge unbekannt.',
    es: 'Este dispositivo no es conocido por el puente iZone.',
  },
  unreachable: {
    en: 'The iZone bridge does not answer. Try again in a moment.',
    fr: 'Le pont iZone ne répond pas. Réessayez dans un instant.',
    de: 'Die iZone-Bridge antwortet nicht. Versuche es gleich noch einmal.',
    es: 'El puente iZone no responde. Vuelva a intentarlo en un momento.',
  },
  refused: {
    en: 'The iZone system refused the command (locked, or not supported by the unit).',
    fr: "Le système iZone a refusé la commande (verrouillé, ou non prise en charge par l'unité).",
    de: 'Das iZone-System hat den Befehl abgelehnt (gesperrt oder vom Gerät nicht unterstützt).',
    es: 'El sistema iZone ha rechazado la orden (bloqueado, o no admitida por la unidad).',
  },
  invalidValue: {
    en: 'Value not accepted.',
    fr: 'Valeur refusée.',
    de: 'Wert nicht angenommen.',
    es: 'Valor no aceptado.',
  },
  fanNotSupported: {
    en: 'This fan speed is not available on this system.',
    fr: "Cette vitesse de ventilation n'existe pas sur ce système.",
    de: 'Diese Lüfterstufe gibt es auf diesem System nicht.',
    es: 'Esta velocidad del ventilador no existe en este sistema.',
  },
  noTemperatureControl: {
    en: 'This zone has no temperature control: only open or closed.',
    fr: "Cette zone n'a pas de régulation de température : seulement ouverte ou fermée.",
    de: 'Diese Zone hat keine Temperaturregelung: nur offen oder geschlossen.',
    es: 'Esta zona no tiene control de temperatura: solo abierta o cerrada.',
  },
};

/** "Setpoint out of range: 15 to 30 °C, in steps of 0.5." */
export const outOfRange = (min, max) => ({
  en: `Setpoint out of range: ${min} to ${max} °C, in steps of 0.5.`,
  fr: `Consigne hors limites : ${min} à ${max} °C, par pas de 0,5.`,
  de: `Solltemperatur außerhalb des Bereichs: ${min} bis ${max} °C, in Schritten von 0,5.`,
  es: `Consigna fuera de rango: de ${min} a ${max} °C, en pasos de 0,5.`,
});

/** The unit setpoint is set by a zone: say which one. */
export const zoneControlled = (zone) => ({
  en: `The temperature of the unit follows the zone "${zone}": change the setpoint of that zone.`,
  fr: `La température de l'unité suit la zone « ${zone} » : changez la consigne de cette zone.`,
  de: `Die Temperatur des Geräts folgt der Zone „${zone}“: Ändere die Solltemperatur dieser Zone.`,
  es: `La temperatura de la unidad sigue la zona «${zone}»: cambie la consigna de esa zona.`,
});

// --- Alerts --------------------------------------------------------------------

// Values of the `kind` variable and of the trigger filter: permanent.
export const ALERT_KINDS = ['filter', 'ac_error', 'unreachable'];

export const ALERT_LABELS = {
  en: {
    filter: 'Filter to clean',
    ac_error: 'Fault of the unit',
    unreachable: 'Bridge not answering',
  },
  fr: {
    filter: 'Filtre à nettoyer',
    ac_error: "Défaut de l'unité",
    unreachable: 'Pont injoignable',
  },
  de: {
    filter: 'Filter reinigen',
    ac_error: 'Störung des Geräts',
    unreachable: 'Bridge antwortet nicht',
  },
  es: {
    filter: 'Filtro por limpiar',
    ac_error: 'Avería de la unidad',
    unreachable: 'Puente sin respuesta',
  },
};

// One line per alert. `code` is the fault code of the unit, `host` the bridge.
export const ALERT_TEXT = {
  en: {
    filter: () => 'The filter of the unit needs a service',
    ac_error: ({ code }) => `The unit reports the fault ${code}`,
    unreachable: ({ host }) => `The bridge does not answer at ${host}`,
  },
  fr: {
    filter: () => "Le filtre de l'unité est à nettoyer",
    ac_error: ({ code }) => `L'unité signale le défaut ${code}`,
    unreachable: ({ host }) => `Le pont ne répond pas à l'adresse ${host}`,
  },
  de: {
    filter: () => 'Der Filter des Geräts muss gereinigt werden',
    ac_error: ({ code }) => `Das Gerät meldet die Störung ${code}`,
    unreachable: ({ host }) => `Die Bridge antwortet nicht unter ${host}`,
  },
  es: {
    filter: () => 'El filtro de la unidad necesita limpieza',
    ac_error: ({ code }) => `La unidad indica la avería ${code}`,
    unreachable: ({ host }) => `El puente no responde en ${host}`,
  },
};

export const NO_ALERT = {
  en: 'No alert',
  fr: 'Aucune alerte',
  de: 'Keine Warnung',
  es: 'Ninguna alerta',
};

const tableFor = (table, language) => table[language] ?? table.en;

export const alertText = (alert, language) => tableFor(ALERT_TEXT, language)[alert.kind](alert);

/** The text of the `alerts` feature: every alert, or "No alert". Never empty. */
export function alertsSummary(alerts, language, max = 250) {
  if (alerts.length === 0) {
    return tableFor(NO_ALERT, language);
  }
  const text = alerts.map((alert) => alertText(alert, language)).join(' ; ');
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

// --- Action reports ------------------------------------------------------------

export const ZONES_SET = {
  en: (count, mode) => `${count} zone(s) set to ${zoneModeLabel(mode, 'en')}.`,
  fr: (count, mode) => `${count} zone(s) en mode ${zoneModeLabel(mode, 'fr')}.`,
  de: (count, mode) => `${count} Zone(n) auf ${zoneModeLabel(mode, 'de')} gestellt.`,
  es: (count, mode) => `${count} zona(s) en modo ${zoneModeLabel(mode, 'es')}.`,
};

export const POWER_SET = {
  en: (on) => (on ? 'Air conditioning on.' : 'Air conditioning off.'),
  fr: (on) => (on ? 'Climatisation allumée.' : 'Climatisation éteinte.'),
  de: (on) => (on ? 'Klimaanlage eingeschaltet.' : 'Klimaanlage ausgeschaltet.'),
  es: (on) => (on ? 'Climatización encendida.' : 'Climatización apagada.'),
};

export const CHECK_TEXT = {
  en: {
    invalid: 'The address in the configuration is not valid.',
    notFound: 'No iZone bridge answered the search: enter its IP address in the configuration.',
    unreachable: (host) => `No iZone bridge answers at ${host}.`,
    found: (name, host, zones) => `${name} answers at ${host}: ${zones} zone(s).`,
    api: (api) => `API ${api}.`,
    control: (allowed) => (allowed ? 'Control on.' : 'Control off (read only).'),
  },
  fr: {
    invalid: "L'adresse de la configuration n'est pas valide.",
    notFound:
      "Aucun pont iZone n'a répondu à la recherche : saisissez son adresse IP dans la configuration.",
    unreachable: (host) => `Aucun pont iZone ne répond à l'adresse ${host}.`,
    found: (name, host, zones) => `${name} répond à l'adresse ${host} : ${zones} zone(s).`,
    api: (api) => `API ${api}.`,
    control: (allowed) => (allowed ? 'Pilotage activé.' : 'Pilotage désactivé (lecture seule).'),
  },
  de: {
    invalid: 'Die Adresse in der Konfiguration ist ungültig.',
    notFound:
      'Keine iZone-Bridge hat auf die Suche geantwortet: Gib ihre IP-Adresse in der Konfiguration ein.',
    unreachable: (host) => `Unter ${host} antwortet keine iZone-Bridge.`,
    found: (name, host, zones) => `${name} antwortet unter ${host}: ${zones} Zone(n).`,
    api: (api) => `API ${api}.`,
    control: (allowed) => (allowed ? 'Steuerung an.' : 'Steuerung aus (nur lesen).'),
  },
  es: {
    invalid: 'La dirección de la configuración no es válida.',
    notFound:
      'Ningún puente iZone respondió a la búsqueda: introduzca su dirección IP en la configuración.',
    unreachable: (host) => `Ningún puente iZone responde en ${host}.`,
    found: (name, host, zones) => `${name} responde en ${host}: ${zones} zona(s).`,
    api: (api) => `API ${api}.`,
    control: (allowed) => (allowed ? 'Control activado.' : 'Control desactivado (solo lectura).'),
  },
};

/**
 * The report of the "Check the connection" action, in every language.
 * @param {{ host: string|null, invalidHost: boolean, reachable: boolean, name: string|null,
 *   zones: number, api: string|null, alerts: object[], allowControl: boolean }} summary
 */
export function checkMessage(summary) {
  return Object.fromEntries(
    LANGS.map((language) => {
      const text = CHECK_TEXT[language];
      if (summary.invalidHost) {
        return [language, text.invalid];
      }
      if (!summary.host) {
        return [language, text.notFound];
      }
      if (!summary.reachable) {
        return [language, text.unreachable(summary.host)];
      }
      const lines = [text.found(summary.name, summary.host, summary.zones)];
      if (summary.api) {
        lines.push(text.api(summary.api.toUpperCase()));
      }
      lines.push(`${alertsSummary(summary.alerts, language, 120)}.`.replace(/\.\.$/, '.'));
      lines.push(text.control(summary.allowControl));
      return [language, lines.join(' ')];
    }),
  );
}
