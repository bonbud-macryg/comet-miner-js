export function bytesToBigIntLE(bytes: Uint8Array): bigint;
export function bigIntToBytesLE(value: bigint, length?: number | null): Uint8Array;
export function tweakPublicKey(signPublicKey: Uint8Array, tweakAtom: bigint): Uint8Array;
export function cometFromPublicKey(tweakedPublicKey: Uint8Array): bigint;
export function suiteCKeys(seed64: Uint8Array, tweakAtom?: bigint): {
  ringBytes: Uint8Array;
  signPublicKey: Uint8Array;
  cryPublicKey: Uint8Array;
  tweakedPrivateKey: Uint8Array;
  tweakedPublicKey: Uint8Array;
  cometAtom: bigint;
};
export function signExpanded(privateKey64: Uint8Array, message: Uint8Array): Uint8Array;
