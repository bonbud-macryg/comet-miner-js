import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { ed25519 } from '@noble/curves/ed25519.js';

import { deriveSuiteC, mineComet, renderResult } from '../src/cometMiner.js';
import { cometFromPublicKey, signExpanded, suiteCKeys, tweakPublicKey } from '../src/keys.js';
import { CometNym, aq, cometNym, english, nymFilter, parseWordlist } from '../src/vanity.js';

// 128-bit vectors from gwbtc/mnemonyms test-vectors.json
const vectors = JSON.parse(readFileSync(new URL('./nym-vectors.json', import.meta.url)));

test('cometNym matches the gwbtc/mnemonyms vectors', () => {
  for (const [hex, nym] of vectors) {
    assert.equal(cometNym(BigInt(`0x${hex}`)), nym);
  }
});

test('CometNym counts printed words and indexes from either end', () => {
  // 1 << 7 sets the low bit of the eleventh word, so two words print
  const nym = new CometNym(1n << 7n);
  assert.equal(nym.length, 2);
  assert.equal(nym.word(1), 1);
  assert.equal(nym.word(-1), nym.word(2));
  assert.equal(nym.word(3), -1);
  assert.equal(nym.word(-3), -1);
});

test('suiteCKeys agrees with deriveSuiteC and signs for its tweaked key', () => {
  for (let i = 0; i < 4; i += 1) {
    const seed = Uint8Array.from({ length: 64 }, (_, j) => (i * 31 + j * 7) & 255);
    const tweak = BigInt(i) * 0x1234567890abcdefn;
    const keys = suiteCKeys(seed, tweak);
    assert.equal(keys.cometAtom, deriveSuiteC(seed, { tweak, materialize: false }).cometAtom);
    assert.deepEqual(tweakPublicKey(keys.signPublicKey, tweak), keys.tweakedPublicKey);
    assert.equal(cometFromPublicKey(keys.tweakedPublicKey), keys.cometAtom);
    const msg = new TextEncoder().encode(`message ${i}`);
    const sig = signExpanded(keys.tweakedPrivateKey, msg);
    assert.ok(ed25519.verify(sig, msg, keys.tweakedPublicKey));
    assert.ok(!ed25519.verify(sig, msg, keys.signPublicKey));
  }
});

test('mineComet keeps to maxWords and vanity specs', () => {
  const short = mineComet({ suite: 'c', maxWords: 11 });
  assert.ok(new CometNym(short.cometAtom).length <= 11);
  assert.equal(renderResult(short).nym, cometNym(short.cometAtom));

  const word = english[1234];
  const hit = mineComet({ suite: 'c', vanity: [`word:-1=${word}`] });
  assert.equal(hit.nym.split('.').at(-1), word);

  const sum = mineComet({ suite: 'c', vanity: ['aq:150:1'] });
  assert.equal(aq(sum.nym.replace(/^\.\./, '').split('.')[0]), 150);
});

test('filters refuse bad specs and English-only predicates on other lists', () => {
  assert.equal(nymFilter({}), null);
  assert.throws(() => nymFilter({ vanity: ['nope:1'] }), /unknown predicate/);
  assert.throws(() => nymFilter({ vanity: ['word:0=aback'] }), /N != 0/);
  assert.throws(() => nymFilter({ maxWords: 13 }), /1\.\.12/);
  const reversed = parseWordlist(english.map((w) => [...w].reverse().join('')).join('\n'));
  assert.throws(() => nymFilter({ vanity: ['rhyme:1,2'], wordlist: reversed }), /English/);
  assert.throws(() => nymFilter({ vanity: ['word:1=aback'], wordlist: reversed }), /not in the mnemonym wordlist/);
  assert.throws(() => mineComet({ suite: 'b', maxWords: 11 }), /suite C/);
});

test('parseWordlist names the line at fault', () => {
  const good = english.join('\r\n');
  assert.equal(parseWordlist(good).length, 2048);
  assert.throws(() => parseWordlist(english.slice(1).join('\n')), /2047 words/);
  assert.throws(() => parseWordlist([...english.slice(0, 2047), 'aback'].join('\n')), /line 2048: 'aback' repeats line 1/);
  assert.throws(() => parseWordlist(['Aback', ...english.slice(1)].join('\n')), /line 1: 'Aback'/);
  assert.throws(() => parseWordlist(['', ...english.slice(1)].join('\n')), /line 1 is blank/);
});
