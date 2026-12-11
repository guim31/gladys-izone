// -----------------------------------------------------------------------------
// A fake iZone bridge on the network, for manual tests and for the test of the
// Docker image: `node tools/fake-izone.mjs [fixture] [port] [host] [udpPort]`
// (fixtures: v1-eight-zones, v2-three-zones; port 80 by default; host
// 0.0.0.0; the UDP discovery answer on udpPort, 12107 by default).
// Every request is printed, so a test can see what the integration sent.
// -----------------------------------------------------------------------------

import { FakeBridge } from '../test/helpers/fakeBridge.js';

const [fixture = 'v1-eight-zones', port = '80', host = '0.0.0.0', udpPort = '12107'] =
  process.argv.slice(2);
const bridge = new FakeBridge(fixture);
const answer = bridge.answer.bind(bridge);
bridge.answer = (req, res, body) => {
  res.on('finish', () => console.log(`${req.method} ${req.url}${body ? ` ${body}` : ''}`));
  answer(req, res, body);
};
await bridge.start(Number(port), host);
await bridge.startUdp(Number(udpPort), host);
console.log(`Fake iZone bridge ${bridge.id} (${bridge.api}) listening on ${host}:${bridge.port}`);
process.on('SIGTERM', () => bridge.stop().then(() => process.exit(0)));
