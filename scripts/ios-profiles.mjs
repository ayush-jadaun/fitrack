// CI (macOS): make sure each bundle ID exists with the capabilities its entitlements need, then create a fresh
// App Store provisioning profile for it. Prints "<bundleId> <profilePath>" per line.
// Usage: node scripts/ios-profiles.mjs <certId> <bundleId>=<entitlementsFile> ...
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { asc } from './asc.mjs';

const CAPS = {
  'aps-environment': 'PUSH_NOTIFICATIONS',
  'com.apple.developer.healthkit': 'HEALTHKIT',
  'com.apple.developer.applesignin': 'APPLE_ID_AUTH',
  'com.apple.security.application-groups': 'APP_GROUPS',
  'com.apple.developer.associated-domains': 'ASSOCIATED_DOMAINS',
};
const [certId, ...pairs] = process.argv.slice(2);
const dir = `${process.env.HOME}/Library/MobileDevice/Provisioning Profiles`;
fs.mkdirSync(dir, { recursive: true });

for (const pair of pairs) {
  const [identifier, entFile] = pair.split('=');
  const ent = entFile && fs.existsSync(entFile) ? JSON.parse(execFileSync('plutil', ['-convert', 'json', '-o', '-', entFile], { encoding: 'utf8' })) : {};

  let bundle = (await asc('GET', `/v1/bundleIds?filter[identifier]=${identifier}&limit=50`)).data.find((b) => b.attributes.identifier === identifier);
  if (!bundle) {
    bundle = (await asc('POST', '/v1/bundleIds', { data: { type: 'bundleIds', attributes: { identifier, name: identifier.replace(/\./g, ' '), platform: 'IOS' } } })).data;
    console.error('registered', identifier);
  }
  const have = new Set((await asc('GET', `/v1/bundleIds/${bundle.id}/bundleIdCapabilities`)).data.map((c) => c.attributes.capabilityType));
  for (const key of Object.keys(ent)) {
    const cap = CAPS[key];
    if (!cap || have.has(cap)) continue;
    const settings = cap === 'APPLE_ID_AUTH'
      ? [{ key: 'APPLE_ID_AUTH_APP_CONSENT', options: [{ key: 'PRIMARY_APP_CONSENT' }] }]
      : undefined;
    await asc('POST', '/v1/bundleIdCapabilities', {
      data: { type: 'bundleIdCapabilities', attributes: { capabilityType: cap, settings }, relationships: { bundleId: { data: { type: 'bundleIds', id: bundle.id } } } },
    });
    console.error('enabled', cap, 'for', identifier);
  }

  const name = `Kaizen CI ${identifier}`;
  for (const p of (await asc('GET', `/v1/bundleIds/${bundle.id}/profiles?limit=50`)).data) {
    if (p.attributes.name === name) await asc('DELETE', `/v1/profiles/${p.id}`);
  }
  const prof = (await asc('POST', '/v1/profiles', {
    data: {
      type: 'profiles',
      attributes: { name, profileType: 'IOS_APP_STORE' },
      relationships: { bundleId: { data: { type: 'bundleIds', id: bundle.id } }, certificates: { data: [{ type: 'certificates', id: certId }] } },
    },
  })).data;
  const path = `${dir}/${prof.attributes.uuid}.mobileprovision`;
  fs.writeFileSync(path, Buffer.from(prof.attributes.profileContent, 'base64'));
  console.log(identifier, path);
}
