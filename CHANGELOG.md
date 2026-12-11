# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

## [1.0.0] - 2026-12-11

### Added

- First version: iZone ducted air conditioning, through the local API of the
  iZone bridge (V1 and V2 generations, chosen automatically), without cloud
  nor account.
- The bridge is searched on the network through the Gladys core when no
  address is entered, and searched again when it stops answering.
- One device for the system: on/off, mode, setpoint, fan speed, return and
  supply air temperatures, alerts.
- One device per zone: mode (open, closed, auto), and the setpoint and
  temperature of a zone with temperature control.
- "Alert on the iZone system" scene trigger (filter to clean, fault of the
  unit, bridge not answering), once per new alert, with the fault code and a
  ready-made message.
- "Set the mode of every zone" scene action; "Check the connection" action.
- "iZone zones" dashboard widget: the unit and every zone on one card, the
  alerts, an on/off button and optional buttons for every zone.
- A switch to make the integration read only. English, French, German and
  Spanish.

[Unreleased]: https://github.com/guim31/gladys-izone/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/guim31/gladys-izone/releases/tag/v1.0.0
