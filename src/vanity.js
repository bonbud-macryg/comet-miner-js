// mnemonyms and vanity-nym filters for mined comets, after the C miner's
// --mnemonym, --nym-words, --vanity and --wordlist options. pure js, so
// node, the browser and workers share it

import { sha256 } from '@noble/hashes/sha2.js';

import { english } from './english.js';
import { rhymeClasses } from './rhymeClasses.js';

export { english };

const WORDS = 2048;
const MAX_WORDS = 12;

// a comet atom as the 16 big-endian bytes a mnemonym encodes
export function cometEntropy(cometAtom) {
  const out = new Uint8Array(16);
  let n = BigInt(cometAtom);
  for (let i = 15; i >= 0; i -= 1) {
    out[i] = Number(n & 0xffn);
    n >>= 8n;
  }
  return out;
}

// twelve 11-bit word indices of a comet: 128 bits of entropy then a 4-bit
// sha-256 checksum, most significant first. the last word holds the
// checksum, so it is hashed only when asked for
export class CometNym {
  constructor(cometAtom) {
    this.entropy = cometEntropy(cometAtom);
    const bits = BigInt(cometAtom) & ((1n << 128n) - 1n);
    this.idx = new Array(MAX_WORDS);
    for (let i = 0; i < 11; i += 1) {
      this.idx[i] = Number((bits >> BigInt(117 - i * 11)) & 0x7ffn);
    }
    this.haveLast = false;
    let first = 0;
    while (first < 11 && this.idx[first] === 0) first += 1;
    this.first = first;
  }

  last() {
    if (!this.haveLast) {
      const low7 = this.entropy[15] & 0x7f;
      this.idx[11] = (low7 << 4) | (sha256(this.entropy)[0] >> 4);
      this.haveLast = true;
    }
    return this.idx[11];
  }

  // printed word count: leading zero words are not printed
  get length() {
    if (this.first === 11 && this.last() === 0) return 0;
    return MAX_WORDS - this.first;
  }

  // wordlist index at a printed position, 1-based from the front or
  // negative from the back; -1 if there is no such position
  word(pos) {
    const len = this.length;
    if (pos === 0 || pos > len || -pos > len) return -1;
    const at = pos > 0 ? MAX_WORDS - len + pos - 1 : MAX_WORDS + pos;
    return at === 11 ? this.last() : this.idx[at];
  }

  indices() {
    const out = [];
    for (let i = 1; i <= this.length; i += 1) out.push(this.word(i));
    return out;
  }
}

// a comet's nym in the given wordlist; two dots, since a freshly mined comet
// is not yet on any pki
export function cometNym(cometAtom, { wordlist = english, dots = '..' } = {}) {
  return dots + new CometNym(cometAtom).indices().map((i) => wordlist[i]).join('.');
}

// a wordlist from text, one word per line: exactly 2048 unique words of a-z.
// trailing whitespace is trimmed, so crlf files work
export function parseWordlist(text) {
  const lines = text.split('\n').map((l) => l.replace(/\s+$/, ''));
  if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
  const seen = new Map();
  lines.forEach((w, i) => {
    if (w === '') throw new Error(`line ${i + 1} is blank`);
    if (!/^[a-z]+$/.test(w)) throw new Error(`line ${i + 1}: '${w}' has a character outside a-z`);
    if (seen.has(w)) throw new Error(`line ${i + 1}: '${w}' repeats line ${seen.get(w) + 1}`);
    seen.set(w, i);
  });
  if (lines.length !== WORDS) throw new Error(`wordlist has ${lines.length} words, needs exactly ${WORDS}`);
  return Object.freeze(lines);
}

const isEnglish = (wordlist) => wordlist === english || wordlist.every((w, i) => w === english[i]);

// alphanumeric qabbala: 0-9 at face value, a=10 .. z=35, summed
export function aq(text) {
  let sum = 0;
  for (const c of text.toLowerCase()) {
    if (c >= '0' && c <= '9') sum += c.charCodeAt(0) - 48;
    else if (c >= 'a' && c <= 'z') sum += c.charCodeAt(0) - 87;
  }
  return sum;
}

// positions like "1,-2": each a non-zero integer within the nym's length
function parsePositions(text, spec) {
  const out = text.split(',').map((p) => Number(p));
  if (out.length === 0 || out.length > MAX_WORDS || out.some((p) => !Number.isInteger(p) || p === 0 || Math.abs(p) > MAX_WORDS)) {
    throw new Error(`${spec}: positions must be non-zero integers in -12..12`);
  }
  return out;
}

// vanity predicates by name: each parses its spec text into a check over a
// CometNym. a check should be cheap; it runs once a candidate
export const predicates = {
  word: {
    usage: 'word:N=WORD      word at position N (1-based; negative counts from the end) is WORD',
    parse(args, { wordlist }) {
      const m = /^(-?\d+)=([a-z]+)$/.exec(args);
      const pos = m ? Number(m[1]) : 0;
      if (!m || pos === 0 || Math.abs(pos) > MAX_WORDS) throw new Error('expected word:N=WORD with N in -12..12, N != 0');
      const idx = wordlist.indexOf(m[2]);
      if (idx < 0) throw new Error(`'${m[2]}' is not in the mnemonym wordlist`);
      return (nym) => nym.word(pos) === idx;
    },
  },
  rhyme: {
    usage: 'rhyme:N,M[,...]  words at the given positions rhyme',
    parse(args, { wordlist }) {
      if (!isEnglish(wordlist)) throw new Error('rhyme classes exist only for the English wordlist');
      const pos = parsePositions(args, 'rhyme');
      if (pos.length < 2) throw new Error('rhyme needs at least two positions');
      return (nym) => {
        const first = nym.word(pos[0]);
        if (first < 0) return false;
        return pos.every((p) => {
          const w = nym.word(p);
          return w >= 0 && rhymeClasses[w] === rhymeClasses[first];
        });
      };
    },
  },
  aq: {
    usage: 'aq:VALUE[:N,M,...]  AQ (base-36 gematria) sum of the whole nym, or of the words at the given positions, equals VALUE',
    parse(args, { wordlist }) {
      const [value, positions] = args.split(':');
      const target = Number(value);
      if (!/^\d+$/.test(value ?? '')) throw new Error('expected aq:VALUE[:N,M,...]');
      const pos = positions === undefined ? null : parsePositions(positions, 'aq');
      const values = wordlist.map(aq);
      return (nym) => {
        const at = pos ?? Array.from({ length: nym.length }, (_, i) => i + 1);
        let sum = 0;
        for (const p of at) {
          const w = nym.word(p);
          if (w < 0) return false;
          sum += values[w];
          if (sum > target) return false;
        }
        return sum === target;
      };
    },
  },
};

export function printPredicates() {
  return Object.keys(predicates).sort().map((k) => predicates[k].usage);
}

// one check over a comet atom from every nym filter given: a maximum word
// count and any number of vanity specs, all of which must hold. null if
// there are no filters, so callers can skip decoding the nym at all
export function nymFilter({ maxWords = null, vanity = [], wordlist = english } = {}) {
  if (maxWords !== null && (!Number.isInteger(maxWords) || maxWords < 1 || maxWords > MAX_WORDS)) {
    throw new Error('maxWords must be an integer in 1..12');
  }
  const checks = vanity.map((spec) => {
    const colon = spec.indexOf(':');
    const name = colon < 0 ? spec : spec.slice(0, colon);
    const pred = predicates[name];
    if (!pred) throw new Error(`unknown predicate '${name}'`);
    return pred.parse(colon < 0 ? '' : spec.slice(colon + 1), { wordlist });
  });
  if (maxWords === null && checks.length === 0) return null;
  return (cometAtom) => {
    const nym = new CometNym(cometAtom);
    if (maxWords !== null && nym.length > maxWords) return false;
    return checks.every((check) => check(nym));
  };
}
