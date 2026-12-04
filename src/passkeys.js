// Passkeys (WebAuthn): sign in with Face ID, Touch ID, Windows Hello, a phone or a security key.
//
// Only what Shed needs, on node:crypto, with no attestation: we don't care which device made a
// passkey, only that the same device signs in with it later. The browser hands us the public key
// already in SPKI form (AuthenticatorAttestationResponse.getPublicKey()), so there is no CBOR to parse.
//
// Registration checks: the ceremony type, a challenge we issued, our origin, our RP ID, that the
// person was present and verified (Face ID, PIN...), and that the key id matches the authenticator's.
// Sign-in checks the same, then the signature over authenticatorData || SHA-256(clientDataJSON).
import { createHash, createPublicKey, verify } from 'node:crypto';

// COSE algorithms we accept: ES256 (almost every passkey), EdDSA, RS256 (Windows Hello).
export const ALGS = [-7, -8, -257];
const FLAG_UP = 0x01, FLAG_UV = 0x04, FLAG_AT = 0x40;

const sha256 = (b) => createHash('sha256').update(b).digest();
export const b64u = (b) => Buffer.from(b).toString('base64url');
const fromB64u = (s, what) => {
  if (typeof s !== 'string' || !/^[A-Za-z0-9_-]*={0,2}$/.test(s) || s.length > 16384) throw new PasskeyError(`The passkey's ${what} is malformed.`);
  return Buffer.from(s, 'base64url');
};

export class PasskeyError extends Error {}

// The parts every ceremony shares: clientDataJSON and the start of authenticatorData.
function checkCommon({ clientDataJSON, authenticatorData }, { type, origin, rpId, challengeOk }) {
  const raw = fromB64u(clientDataJSON, 'client data');
  let client;
  try { client = JSON.parse(raw.toString('utf8')); } catch { throw new PasskeyError('The passkey\'s client data is malformed.'); }
  if (!client || client.type !== type) throw new PasskeyError('That wasn\'t a passkey sign-in.');
  if (client.origin !== origin) throw new PasskeyError('That passkey answer came from another site.');
  if (client.crossOrigin === true) throw new PasskeyError('Passkeys only work on Shed itself, not inside another site.');
  if (typeof client.challenge !== 'string' || !challengeOk(client.challenge)) throw new PasskeyError('That passkey request expired. Try again.');
  const auth = fromB64u(authenticatorData, 'authenticator data');
  if (auth.length < 37) throw new PasskeyError('The passkey\'s authenticator data is too short.');
  if (!auth.subarray(0, 32).equals(sha256(rpId))) throw new PasskeyError('That passkey belongs to another site.');
  const flags = auth[32];
  if (!(flags & FLAG_UP)) throw new PasskeyError('The passkey didn\'t confirm you were there.');
  if (!(flags & FLAG_UV)) throw new PasskeyError('The passkey didn\'t check it was you (Face ID, fingerprint or PIN).');
  return { raw, client, auth, flags, signCount: auth.readUInt32BE(33) };
}

// A new passkey. body: { id, clientDataJSON, authenticatorData, publicKey, alg, transports? } (base64url).
// Returns what to store: { id, publicKey (SPKI, base64url), alg, signCount, transports }.
export function verifyRegistration(body, { origin, rpId, challengeOk }) {
  const { auth, flags, signCount } = checkCommon(body, { type: 'webauthn.create', origin, rpId, challengeOk });
  if (!(flags & FLAG_AT)) throw new PasskeyError('The passkey didn\'t include its key.');
  // Attested credential data: aaguid (16), id length (2), id.
  if (auth.length < 55) throw new PasskeyError('The passkey\'s authenticator data is too short.');
  const idLen = auth.readUInt16BE(53);
  const credId = auth.subarray(55, 55 + idLen);
  if (credId.length !== idLen || !idLen || idLen > 1023) throw new PasskeyError('The passkey\'s id is malformed.');
  if (!credId.equals(fromB64u(body.id, 'id'))) throw new PasskeyError('The passkey\'s id doesn\'t match its key.');
  const alg = Number(body.alg);
  if (!ALGS.includes(alg)) throw new PasskeyError('This device makes a kind of passkey Shed doesn\'t support yet.');
  const spki = fromB64u(body.publicKey, 'public key');
  let key;
  try { key = createPublicKey({ key: spki, format: 'der', type: 'spki' }); } catch { throw new PasskeyError('The passkey\'s public key is malformed.'); }
  const kind = key.asymmetricKeyType;
  if ((alg === -7 && kind !== 'ec') || (alg === -8 && kind !== 'ed25519') || (alg === -257 && kind !== 'rsa')) throw new PasskeyError('The passkey\'s key doesn\'t match its algorithm.');
  if (alg === -7 && key.asymmetricKeyDetails?.namedCurve !== 'prime256v1') throw new PasskeyError('The passkey\'s key doesn\'t match its algorithm.');
  const transports = Array.isArray(body.transports) ? body.transports.filter((t) => typeof t === 'string' && /^[a-z-]{1,20}$/.test(t)).slice(0, 8) : [];
  return { id: b64u(credId), publicKey: b64u(spki), alg, signCount, transports };
}

// A sign-in. body: { id, clientDataJSON, authenticatorData, signature } (base64url); stored: the row from registration.
// Returns the new signature counter.
export function verifyAssertion(body, stored, { origin, rpId, challengeOk }) {
  const { raw, auth, signCount } = checkCommon(body, { type: 'webauthn.get', origin, rpId, challengeOk });
  const sig = fromB64u(body.signature, 'signature');
  const key = createPublicKey({ key: Buffer.from(stored.public_key, 'base64url'), format: 'der', type: 'spki' });
  const data = Buffer.concat([auth, sha256(raw)]);
  let ok = false;
  try { ok = verify(stored.alg === -8 ? null : 'sha256', data, key, sig); } catch { ok = false; }
  if (!ok) throw new PasskeyError('That passkey\'s signature didn\'t check out.');
  // Synced passkeys always say 0. A device that counts must count up, or the passkey may have been copied.
  if ((signCount || stored.sign_count) && signCount <= stored.sign_count) throw new PasskeyError('That passkey looks like a copy. Sign in with your email instead, and remove the passkey.');
  return signCount;
}

// A short, readable default name from the browser's user agent: "Mac", "iPhone", "Windows"...
export function deviceName(ua) {
  const s = String(ua || '');
  for (const [re, name] of [[/iPhone/, 'iPhone'], [/iPad/, 'iPad'], [/Android/, 'Android'], [/Macintosh|Mac OS X/, 'Mac'], [/Windows/, 'Windows'], [/CrOS/, 'Chromebook'], [/Linux/, 'Linux']]) if (re.test(s)) return name;
  return 'Passkey';
}
