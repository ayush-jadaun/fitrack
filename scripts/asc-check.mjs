// CI sanity check: signs an App Store Connect JWT with the key and lists apps. Exits 1 if Apple rejects it.
import crypto from 'node:crypto';
import fs from 'node:fs';
const { ASC_KEY_PATH: path, ASC_KEY_ID: kid, ASC_ISSUER_ID: iss } = process.env;
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const now = Math.floor(Date.now() / 1000);
const head = b64({ alg: 'ES256', kid, typ: 'JWT' }) + '.' + b64({ iss, iat: now, exp: now + 600, aud: 'appstoreconnect-v1' });
const sig = crypto.sign('sha256', Buffer.from(head), { key: crypto.createPrivateKey(fs.readFileSync(path)), dsaEncoding: 'ieee-p1363' });
const r = await fetch('https://api.appstoreconnect.apple.com/v1/apps?limit=1', { headers: { Authorization: `Bearer ${head}.${sig.toString('base64url')}` } });
console.log('App Store Connect key check:', r.status, new Date().toISOString());
if (!r.ok) { console.log(await r.text()); process.exit(1); }
