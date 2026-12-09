export const english: readonly string[];
export function cometEntropy(cometAtom: bigint): Uint8Array;
export class CometNym {
  constructor(cometAtom: bigint);
  readonly length: number;
  word(pos: number): number;
  indices(): number[];
}
export function cometNym(cometAtom: bigint, options?: { wordlist?: readonly string[]; dots?: string }): string;
export function parseWordlist(text: string): readonly string[];
export function aq(text: string): number;
export const predicates: Record<string, { usage: string; parse(args: string, ctx: { wordlist: readonly string[] }): (nym: CometNym) => boolean }>;
export function printPredicates(): string[];
export function nymFilter(options?: { maxWords?: number | null; vanity?: string[]; wordlist?: readonly string[] }): ((cometAtom: bigint) => boolean) | null;
