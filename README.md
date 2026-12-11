# iZone for Gladys Assistant

A [Gladys Assistant](https://gladysassistant.com) external integration for
**iZone** ducted air conditioning (zone control and unit control), through the
local HTTP API of the iZone bridge: no cloud, no account.

> **Developed without the hardware: feedback welcome.** It follows the iZone
> Ethernet interface document and the local API of the Home Assistant
> integration (python-izone), and is tested against a faithful fake bridge
> (both API generations, UDP search, outages). Please report how it works with
> yours in the [issues](https://github.com/guim31/gladys-izone/issues).

## What it does

- **One device for the system**: on/off, mode (auto, cool, heat, dry, fan),
  setpoint (0.5 °C steps), fan speed, return and supply air temperatures, the
  active alerts in words.
- **One device per zone**: open / closed / auto (temperature), and the setpoint
  and temperature of a zone with temperature control.
- **Search**: leave the address empty and the bridge is found on the network
  (UDP, sent by the Gladys core).
- **Scenes**: an "Alert on the iZone system" trigger (filter, fault code of the
  unit, bridge not answering); a "Set the mode of every zone" action.
- **Dashboard**: an "iZone zones" widget with the unit and every zone on one
  card, an on/off button and optional buttons for every zone.
- A switch to make it read only. English, French, German and Spanish.

## Requirements

- An iZone system with its bridge on your network (a fixed IP address is best).
- Gladys Assistant 5.2 or later.

## Installation

In Gladys: **Integrations → Install from GitHub**, then the address of this
repository, `https://github.com/guim31/gladys-izone`. Leave the address of the
bridge empty to search it (or enter it), and add the devices from the Discovery
tab.

The user documentation is in [`docs/`](docs/en.md) (also in
[French](docs/fr.md), [German](docs/de.md) and [Spanish](docs/es.md)); Gladys
shows it in the configuration screen.

## Limits

- The bridge is read every 30 s by default (15 s to 5 min); its UDP change
  notifications cannot reach the sandboxed container.
- Sleep timer, favourites, schedules, Free Air, zone airflow limits and the
  power monitor are not handled.
- The V2 API (newer bridges) is implemented from the vendor header and
  python-izone, without a bridge to confirm it.
- One bridge per installation of the integration.

## Development

```bash
npm ci
npm run format:check && npm run lint && npm test
node tools/fake-izone.mjs v1-eight-zones 8080   # a fake bridge on the network
```

The tests run the integration against the SDK's fake Gladys and a fake bridge
served over HTTP and UDP (`test/helpers/fakeBridge.js`). See
[`CLAUDE.md`](CLAUDE.md) for the architecture and the pitfalls.

## Credits

- The iZone Ethernet interface document (AC-DOC-1401-11), by iZone: the V1 API
  and the discovery; its examples are the base of the V1 fixture.
- The [Home Assistant integration](https://www.home-assistant.io/integrations/izone/)
  `izone` (Apache 2.0): which features to expose, who owns the unit setpoint.
- The [python-izone](https://github.com/Swamp-Ig/pizone) library by Swamp-Ig
  (GPL-3.0): the V2 API and the habits of real bridges. Read for the protocol
  only: this integration shares no code with it.
- Logo of the cover: iZone, from its website; trademark of its owner.

Not affiliated with iZone or Airstream Components. Apache 2.0, see
[`LICENSE`](LICENSE).
