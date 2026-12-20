// This phone's approval key (ECDSA P-256), as the PWA makes it with WebCrypto. The laptop trusts the public
// half on first use (POST /register-key, base64 SPKI) and only counts answers signed with it:
// sign("<id>:<yes|no>:<nonce>"), SHA-256, raw r||s (IEEE P1363), base64. Pure: tested under Node.
import { p256 } from '@noble/curves/nist.js';
import { answerText, fromHex, toBase64 } from './protocol.ts';

// DER prefix of SubjectPublicKeyInfo for id-ecPublicKey + prime256v1, followed by the 65-byte uncompressed point.
const SPKI_P256_PREFIX = fromHex('3059301306072a8648ce3d020106082a8648ce3d030107034200');

/** A secret key from 32 random bytes (caller supplies them: expo-crypto on the phone, node:crypto in tests). */
export function secretKeyFrom(random32: Uint8Array): Uint8Array | null {
  try {
    p256.getPublicKey(random32); // throws if 0 or >= n (vanishingly rare): caller retries with new bytes
    return random32;
  } catch {
    return null;
  }
}

export function publicKeySpki(sk: Uint8Array): string {
  const point = p256.getPublicKey(sk, false); // 0x04 || X || Y
  const der = new Uint8Array(SPKI_P256_PREFIX.length + point.length);
  der.set(SPKI_P256_PREFIX);
  der.set(point, SPKI_P256_PREFIX.length);
  return toBase64(der);
}

/** Deterministic (RFC 6979) signature: needs no random source at signing time. */
export function signAnswer(sk: Uint8Array, id: string, approve: boolean, nonce: string): string {
  const sig = p256.sign(new TextEncoder().encode(answerText(id, approve, nonce)), sk); // prehash sha256, 64-byte compact
  return toBase64(sig);
}
