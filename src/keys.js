// suite C key math, shared by the node and browser miners: the keys a 64-byte
// seed makes, the tweak that moves the signing key, the comet that tweaked
// key names, and signing with the tweaked key. pure js, so an application can
// derive, verify and sign without the miner

import { ed25519 } from '@noble/curves/ed25519.js';
import { sha256, sha512 } from '@noble/hashes/sha2.js';

const SUITE_C_SALT = Uint8Array.from([0x63, 0x66, 0x69, 0x67]);
const L = ed25519.Point.Fn.ORDER;

// n times the base point; noble refuses a zero scalar, so name the identity
const mulBase = (n) => (n === 0n ? ed25519.Point.ZERO : ed25519.Point.BASE.multiply(n));

export function bytesToBigIntLE(bytes) {
  let out = 0n;
  for (let i = bytes.length - 1; i >= 0; i -= 1) out = (out << 8n) | BigInt(bytes[i]);
  return out;
}

// an atom as little-endian bytes: exactly .length if given, else as few as fit
export function bigIntToBytesLE(value, length = null) {
  if (value < 0n) throw new Error('negative atoms are not supported');
  const bytes = [];
  for (let n = value; n > 0n; n >>= 8n) bytes.push(Number(n & 0xffn));
  if (length === null) return Uint8Array.from(bytes);
  if (bytes.length > length) throw new Error(`atom does not fit in ${length} bytes`);
  const out = new Uint8Array(length);
  out.set(bytes);
  return out;
}

const concat = (...parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
};

// hoon's +shas: sha-256 of a salt xored into sha-256 of the message
function shas(salt, message) {
  const mid = sha256(message);
  if (salt.length > 32) {
    const salted = Uint8Array.from(salt);
    for (let i = 0; i < 32; i += 1) salted[i] ^= mid[i];
    return sha256(salted);
  }
  const salted = Uint8Array.from(mid);
  for (let i = 0; i < salt.length; i += 1) salted[i] ^= salt[i];
  return sha256(salted);
}

// hoon's +shaf: +shas folded to 128 bits
function shaf(salt, message) {
  const full = shas(salt, message);
  const out = new Uint8Array(16);
  for (let i = 0; i < 16; i += 1) out[i] = full[i] ^ full[i + 16];
  return out;
}

// an expanded ed25519 key: clamped scalar, then the nonce prefix
function keypairFromSeed(seed32) {
  const privateKey = Uint8Array.from(sha512(seed32));
  privateKey[0] &= 248;
  privateKey[31] &= 63;
  privateKey[31] |= 64;
  const scalar = bytesToBigIntLE(privateKey.slice(0, 32)) % L;
  return { publicKey: mulBase(scalar).toBytes(), privateKey };
}

// the scalar a tweak adds to a signing key: sha-256 of the key and the
// tweak atom's bytes, top bit cleared
function tweakScalar(signPublicKey, tweakAtom) {
  const n = sha256(concat(signPublicKey, bigIntToBytesLE(BigInt(tweakAtom))));
  return { bytes: n, scalar: (bytesToBigIntLE(Uint8Array.from(n, (b, i) => (i === 31 ? b & 127 : b))) % L) };
}

// the tweaked public key, from the untweaked one alone; a verifier needs
// nothing secret to check that a key and a tweak name a comet
export function tweakPublicKey(signPublicKey, tweakAtom) {
  const { scalar } = tweakScalar(signPublicKey, tweakAtom);
  const point = ed25519.Point.fromBytes(signPublicKey).add(mulBase(scalar));
  return point.toBytes();
}

// the comet a tweaked signing key names
export function cometFromPublicKey(tweakedPublicKey) {
  return bytesToBigIntLE(shaf(SUITE_C_SALT, tweakedPublicKey));
}

// every key a 64-byte seed makes under a tweak
export function suiteCKeys(seed64, tweakAtom = 0n) {
  if (!(seed64 instanceof Uint8Array) || seed64.length !== 64) throw new Error('seed must be 64 bytes');
  const ringBytes = sha512(seed64);
  const sign = keypairFromSeed(ringBytes.slice(0, 32));
  const cry = keypairFromSeed(ringBytes.slice(32, 64));
  const t = tweakScalar(sign.publicKey, tweakAtom);
  const oldScalar = bytesToBigIntLE(sign.privateKey.slice(0, 32)) % L;
  const tweakedPrivateKey = Uint8Array.from(sign.privateKey);
  tweakedPrivateKey.set(bigIntToBytesLE((oldScalar + t.scalar) % L, 32), 0);
  tweakedPrivateKey.set(sha512(concat(sign.privateKey.slice(32, 64), t.bytes)).slice(0, 32), 32);
  const tweakedPublicKey = mulBase(bytesToBigIntLE(tweakedPrivateKey.slice(0, 32)) % L).toBytes();
  return {
    ringBytes,
    signPublicKey: sign.publicKey,
    cryPublicKey: cry.publicKey,
    tweakedPrivateKey,
    tweakedPublicKey,
    cometAtom: cometFromPublicKey(tweakedPublicKey),
  };
}

// an ed25519 signature from an expanded key, which a tweaked key is: it has
// no seed. any standard verifier accepts it against the tweaked public key
export function signExpanded(privateKey64, message) {
  const a = bytesToBigIntLE(privateKey64.slice(0, 32)) % L;
  const A = mulBase(a).toBytes();
  const r = bytesToBigIntLE(sha512(concat(privateKey64.slice(32, 64), message))) % L;
  const R = mulBase(r).toBytes();
  const k = bytesToBigIntLE(sha512(concat(R, A, message))) % L;
  return concat(R, bigIntToBytesLE((r + k * a) % L, 32));
}
