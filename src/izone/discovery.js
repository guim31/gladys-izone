// -----------------------------------------------------------------------------
// UDP discovery of iZone bridges (iZone Ethernet Interface, § 2.2):
//   the controller sends "IASD" to 255.255.255.255:12107;
//   the bridge answers "ASPort_12107,Mac_<bridge id>,IP_<bridge address>".
// The container sits on a bridge network, where broadcast does not reach the
// LAN: the Gladys core sends the request for us (`scanNetwork`,
// `udp-active-broadcast`, manifest `network_discovery`) and hands back the raw
// answers. This file only forges the request and reads the answers.
// -----------------------------------------------------------------------------

export const DISCOVERY_PORT = 12107;
export const DISCOVERY_REQUEST = Buffer.from('IASD', 'ascii');

const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

/**
 * Reads one answer. Returns { uid, host, port } or null when the datagram is
 * not an iZone answer (the request itself, echoed back, for example).
 * @param {Buffer|string} payload
 * @param {string} [sourceIp] the sender, used when the answer has no address
 */
export function parseAnswer(payload, sourceIp) {
  const textValue = Buffer.isBuffer(payload) ? payload.toString('latin1') : String(payload);
  const parts = textValue.trim().split(',');
  const head = parts[0]?.match(/^ASPort_(\d{1,5})$/);
  if (!head || parts.length < 3) {
    return null;
  }
  const value = (part) => part.slice(part.indexOf('_') + 1).trim();
  const uid = value(parts[1]);
  let host = value(parts[2]);
  if (!IPV4.test(host) || !host.split('.').every((byte) => Number(byte) <= 255)) {
    host = sourceIp && IPV4.test(sourceIp) ? sourceIp : null;
  }
  // python-izone ignores the all-zero id of a bridge not set up yet.
  if (!/^\d{1,12}$/.test(uid) || /^0+$/.test(uid) || !host) {
    return null;
  }
  return { uid, host };
}

/**
 * The bridges in the raw results of `scanNetwork`, one per id (the last
 * address heard wins), sorted by id.
 * @param {Array<{ source_ip: string, payload_base64: string }>} replies
 */
export function bridgesFrom(replies) {
  const found = new Map();
  for (const reply of replies ?? []) {
    if (typeof reply?.payload_base64 !== 'string') {
      continue;
    }
    const answer = parseAnswer(Buffer.from(reply.payload_base64, 'base64'), reply.source_ip);
    if (answer) {
      found.set(answer.uid, answer);
    }
  }
  return [...found.values()].sort((a, b) => a.uid.localeCompare(b.uid));
}
