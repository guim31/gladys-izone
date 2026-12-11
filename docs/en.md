# iZone

This integration connects Gladys to an **iZone** ducted air conditioning
system (zone control and unit control, made by Airstream Components in
Australia) through its **iZone bridge**, over your local network: no cloud,
no account.

> **Developed without the hardware: feedback welcome.** It follows the
> iZone Ethernet interface document and the local API used by the Home
> Assistant integration (python-izone), and was tested against a faithful
> simulation of a bridge (both API generations, UDP search, outages). Tell us
> how it works with yours on
> [GitHub](https://github.com/guim31/gladys-izone/issues).

Not affiliated with iZone or Airstream Components.

## What you get

### The air conditioner

One device for the system (`iZone 000012345`, the id of the bridge):

- **On/off**;
- **Mode**: Auto, Cool, Heat, Dry, Fan;
- **Setpoint**: the target temperature of the unit, by steps of 0.5 °C
  (15 to 30 °C, or the limits of the economy lock);
- **Fan speed**: Low, Medium, High, Top or Auto, as your system offers
  them;
- **Return air temperature** and **Supply air temperature**: the air
  coming back to the unit and the air it blows into the ducts;
- **Alerts**: the active alerts in plain words, or "No alert".

On many systems the unit follows the temperature of one zone (the touch
screen shows it as the control zone): the setpoint then shown on the unit
is the setpoint of that zone, and is changed on the zone. Changing it on
the unit gives a message naming the zone.

### The zones

One device per zone, named after the zone (`Living (iZone)`):

- **Zone mode**: **Open**, **Closed** or **Auto (temperature)**: the
  damper of the zone is open, closed, or regulated to the setpoint of the
  zone. A zone without a temperature sensor (open/close or constant zone)
  is only Open or Closed;
- **Setpoint** and **Temperature**: for a zone with temperature control.

The alerts are **Filter to clean** (the filter warning of the system),
**Fault of the unit** (with the fault code the unit gives) and
**Bridge not answering** (three reads in a row failed).

## Requirements

- An iZone system with an iZone bridge (the "CB" module) connected to your
  network. A fixed IP address is best (a DHCP reservation in your router).
- Gladys 5.2 or later.

## Configuration

1. Install the integration: **Integrations → Install from GitHub**, address
   `https://github.com/guim31/gladys-izone`.
2. **IP address of the bridge**: leave it empty, and Gladys searches the
   bridge on your network (the request the iZone app sends, through the
   Gladys core). If nothing is found, enter the address: your router lists
   it, and the touch screen shows it in its network settings.
3. **Refresh interval**: how often the bridge is read, 30 seconds by
   default.
4. **Allow Gladys to control the air conditioning**: on by default. Turn it
   off and Gladys only reads.
5. **Language of the device names**: the language of the feature names,
   the options and the alert texts (French by default). Names are given when
   a device is added: change it before adding the devices.
6. Save, then add the system and the zones you want from the **Discovery**
   tab.

## Actions

- **Check the connection**: reads the bridge now (searching it again when
  the address is empty) and reports its zones, its API generation and its
  alerts.

Commands take effect at once; the bridge is read again three seconds later to
show what the system applied.

## Scenes

The integration adds its own cards to the scene editor, under the
**Integrations** category:

- **Alert on the iZone system** (trigger): a new alert, once per alert.
  Pick the kinds of alerts, or leave empty for all. The following actions
  can use `{{triggerEvent.data.message}}` (a ready-made message),
  `{{triggerEvent.data.kind}}` (`filter`, `ac_error`, `unreachable`) and
  `{{triggerEvent.data.code}}` (the fault code). Alerts already there when
  the integration starts are shown on the system device, not fired.
- **Set the mode of every zone** (action): every zone Open, Closed or Auto
  (temperature) in one step: all closed when you leave, all in Auto when
  you come back. Auto leaves the zones without temperature control as they
  are. It returns the number of zones concerned.

On/off, mode, setpoint and fan of the unit, and the mode and setpoint of a
zone, are the usual "Control a device" actions of Gladys. Every command
needs **Allow Gladys to control the air conditioning**.

## Dashboard

Add the **iZone zones** widget: the unit on the first line (mode, return
air temperature → setpoint, fan), then every zone with its temperature,
its setpoint and its mode; then the active alerts. Past ten zones, the last
line counts the others.

- **Show the alerts**: on by default.
- **Show the on/off button**: on by default, turns the unit on or off.
- **Show the buttons for every zone**: off by default. Three buttons put
  every zone Open, Closed or in Auto; the current choice shows a check
  icon.

The buttons only show when control is allowed.

## Limits

- The search goes through the Gladys core (Gladys 5.2 or later). If your
  bridge answers to a fixed port instead of the sender, nothing comes back:
  enter its address.
- The bridge also announces changes in UDP broadcast: the integration
  cannot hear them from its container, and reads the bridge at the
  interval instead.
- Not handled: sleep timer, favourites and schedules, Free Air (shown by
  Home Assistant as an eco preset), minimum and maximum airflow of the
  zones, the iZone power monitor.
- A newer bridge speaks the "V2" API, an older one the "V1" API: both are
  supported, chosen automatically. The V2 enums come from the vendor
  documentation and python-izone, without a bridge to confirm them here.

## Troubleshooting

- "No iZone bridge found on the network": enter its address in the
  configuration. Check it by opening `http://<address>/SystemSettings` in a
  browser on the same network: an older bridge shows a JSON document (a
  newer one may answer nothing there, which is normal).
- "The iZone bridge does not answer": check its IP address and its network
  cable.
- "The iZone system refused the command": the system may be locked on the
  touch screen, or the unit may not support it (some units only accept
  on/off).
- The integration logs are in **Integrations → iZone → Logs**; set
  `LOG_LEVEL=debug` for every read.

## Credits

Built on the iZone Ethernet interface document (AC-DOC-1401-11) and on the
work of the
[Home Assistant integration](https://www.home-assistant.io/integrations/izone/)
(Apache 2.0) and of the [python-izone](https://github.com/Swamp-Ig/pizone)
library by Swamp-Ig (GPL-3.0, read for the protocol, no code copied).
