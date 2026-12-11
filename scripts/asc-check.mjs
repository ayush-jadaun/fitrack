// CI sanity check: App Store Connect key works. Exits 1 if Apple rejects it.
import { asc } from './asc.mjs';
await asc('GET', '/v1/apps?limit=1');
console.log('App Store Connect key OK');
