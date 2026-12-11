# Security policy

## Reporting a vulnerability

Please do **not** report a security problem in a public issue, pull request or
forum post.

Report it privately through GitHub instead: open the **Security** tab of this
repository, then **Report a vulnerability**.

No such button? Private reporting is not enabled yet: open an issue that only
asks the maintainers for a private contact, without any detail of the problem,
and send the report there.

Include, when you can:

- the version of the integration and of Gladys;
- what an attacker can do, and the steps to reproduce it;
- the log lines that help (remove tokens, passwords and addresses first).

The fix ships as a new version of the integration, and the advisory is
published once users can update.

## Supported versions

Only the latest release receives security fixes: update the integration from
Gladys before reporting a problem.

## Scope

In scope: the code of this repository and the Docker image it publishes.

The integration stores nothing under `/data` and holds no secret: the iZone
bridge has no authentication. It only talks to Gladys and to the bridge: over
HTTP on your local network, at the address typed in its configuration or the
one the bridge gave to the UDP search (the search itself is sent by the Gladys
core, on port 12107 of your local network). Commands (on/off, mode, setpoint,
fan, zones) are only sent when "Allow Gladys to control the air conditioning"
is on. Anyone on your local network can do the same with the bridge: keep it on
a trusted network.

Out of scope: Gladys Assistant itself (see its
[security policy](https://github.com/GladysAssistant/Gladys/security/policy)),
and the iZone bridge, its firmware and the iZone cloud.
