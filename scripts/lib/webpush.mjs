// Web Push sem dependências: criptografia aes128gcm (RFC 8291) + VAPID (RFC 8292).
import crypto from 'node:crypto';

export const b64u = {
  enc: (buf) => Buffer.from(buf).toString('base64url'),
  dec: (s) => Buffer.from(String(s).replace(/\s+/g, ''), 'base64url'),
};

const hmac = (key, data) => crypto.createHmac('sha256', key).update(data).digest();

/**
 * Criptografa o payload para uma inscrição push.
 * `salt` e `asPrivate` só são passados nos testes (valores do RFC 8291).
 */
export function encrypt(plaintext, uaPublicB64, authB64, { salt = crypto.randomBytes(16), asPrivate, recordSize = 4096 } = {}) {
  const uaPublic = b64u.dec(uaPublicB64);
  const auth = b64u.dec(authB64);
  if (uaPublic.length !== 65) throw new Error('Chave p256dh inválida');
  const ecdh = crypto.createECDH('prime256v1');
  if (asPrivate) ecdh.setPrivateKey(asPrivate);
  else ecdh.generateKeys();
  const asPublic = ecdh.getPublicKey();
  const ecdhSecret = ecdh.computeSecret(uaPublic);

  const prkKey = hmac(auth, ecdhSecret);
  const keyInfo = Buffer.concat([Buffer.from('WebPush: info\0'), uaPublic, asPublic]);
  const ikm = hmac(prkKey, Buffer.concat([keyInfo, Buffer.from([1])]));
  const prk = hmac(salt, ikm);
  const cek = hmac(prk, Buffer.from('Content-Encoding: aes128gcm\0\x01', 'binary')).subarray(0, 16);
  const nonce = hmac(prk, Buffer.from('Content-Encoding: nonce\0\x01', 'binary')).subarray(0, 12);

  const cipher = crypto.createCipheriv('aes-128-gcm', cek, nonce);
  const padded = Buffer.concat([Buffer.from(plaintext), Buffer.from([2])]);
  const body = Buffer.concat([cipher.update(padded), cipher.final(), cipher.getAuthTag()]);
  const rs = Buffer.alloc(4);
  rs.writeUInt32BE(recordSize);
  const header = Buffer.concat([salt, rs, Buffer.from([asPublic.length]), asPublic]);
  return { body: Buffer.concat([header, body]), debug: { ecdhSecret, prkKey, ikm, prk, cek, nonce } };
}

/** Cabeçalho Authorization VAPID (JWT ES256). */
export function vapidAuth(endpoint, { pub, priv, subject }, ttlSeconds = 12 * 3600) {
  const aud = new URL(endpoint).origin;
  const header = b64u.enc(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
  const claims = b64u.enc(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + ttlSeconds, sub: subject }));
  const pubRaw = b64u.dec(pub);
  const key = crypto.createPrivateKey({
    format: 'jwk',
    key: { kty: 'EC', crv: 'P-256', d: priv, x: b64u.enc(pubRaw.subarray(1, 33)), y: b64u.enc(pubRaw.subarray(33, 65)) },
  });
  const sig = crypto.sign('sha256', Buffer.from(`${header}.${claims}`), { key, dsaEncoding: 'ieee-p1363' });
  return `vapid t=${header}.${claims}.${b64u.enc(sig)}, k=${pub}`;
}

export async function sendPush(subscription, payload, vapid, { ttl = 86400, urgency = 'normal', topic } = {}) {
  const { endpoint, keys } = subscription || {};
  if (!endpoint || !keys?.p256dh || !keys?.auth) throw new Error('Inscrição push incompleta');
  const { body } = encrypt(Buffer.from(JSON.stringify(payload)), keys.p256dh, keys.auth);
  const headers = {
    Authorization: vapidAuth(endpoint, vapid),
    'Content-Encoding': 'aes128gcm',
    'Content-Type': 'application/octet-stream',
    TTL: String(ttl),
    Urgency: urgency,
  };
  if (topic) headers.Topic = topic;
  const res = await fetch(endpoint, { method: 'POST', headers, body });
  const text = res.ok ? '' : await res.text().catch(() => '');
  return { status: res.status, ok: res.ok, text: text.slice(0, 200) };
}

/** Lê o segredo PUSH_CONFIG: um JSON por linha ou uma lista JSON. */
export function parsePushConfig(raw) {
  if (!raw || !String(raw).trim()) return [];
  const s = String(raw).trim();
  let items = [];
  try {
    const j = JSON.parse(s);
    items = Array.isArray(j) ? j : [j];
  } catch {
    for (const line of s.split(/\r?\n/)) {
      const t = line.trim().replace(/,$/, '');
      if (!t) continue;
      try {
        items.push(JSON.parse(t));
      } catch {
        /* linha inválida */
      }
    }
  }
  return items.filter((c) => c && c.sub?.endpoint && c.vapid?.pub && c.vapid?.priv);
}
