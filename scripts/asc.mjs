// Minimal App Store Connect API client (JWT signed with the API key in ASC_KEY_PATH / ASC_KEY_ID / ASC_ISSUER_ID).
import crypto from 'node:crypto'; import fs from 'node:fs';
const { ASC_KEY_PATH, ASC_KEY_ID: kid, ASC_ISSUER_ID: iss } = process.env;
export async function asc(method, path, body) {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const head = b64({ alg: 'ES256', kid, typ: 'JWT' }) + '.' + b64({ iss, iat: now, exp: now + 600, aud: 'appstoreconnect-v1' });
  const sig = crypto.sign('sha256', Buffer.from(head), { key: crypto.createPrivateKey(fs.readFileSync(ASC_KEY_PATH)), dsaEncoding: 'ieee-p1363' }).toString('base64url');
  const r = await fetch('https://api.appstoreconnect.apple.com' + path, { method, headers: { Authorization: `Bearer ${head}.${sig}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  const t = await r.text(); const j = t ? JSON.parse(t) : {};
  if (!r.ok) throw new Error(`${method} ${path} -> ${r.status} ${JSON.stringify(j.errors?.map((e) => e.detail))}`);
  return j;
}
