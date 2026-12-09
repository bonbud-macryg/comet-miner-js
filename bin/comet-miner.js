#!/usr/bin/env node

import { readFileSync } from 'node:fs';

import {
  mineComet,
  parsePatpWord,
  renderResult,
} from '../src/cometMiner.js';
import { english, parseWordlist, printPredicates } from '../src/vanity.js';

function printHelp() {
  console.log('Usage: comet-miner [-b | -c] [options] [star ...]');
  console.log('');
  console.log('Options:');
  console.log('  -b, --suite-b         Mine a crypto suite B comet');
  console.log('  -c, --suite-c         Mine a crypto suite C comet');
  console.log('  -t, --tweak <atom>    Tweak atom for suite C');
  console.log('  -l, --life <n>        Life value (default: 1)');
  console.log('  -r, --rift <n>        Rift value (default: 0)');
  console.log('  -p, --prefix <star>   Require the final 16-bit chunk to match a star');
  console.log('  -a, --any-star        Ignore positional star filters');
  console.log('  -n, --nym-words <n>   Mine a nym of at most n words (1-12; suite C)');
  console.log('  -V, --vanity <spec>   Only accept nyms satisfying a vanity predicate');
  console.log('                        (repeatable; all must match; suite C)');
  console.log('  -w, --wordlist <file> Print and match nyms with the 2048 words in file,');
  console.log('                        one per line, instead of the English list (suite C)');
  console.log('  -h, --help            Show this help');
  console.log('');
  console.log('Vanity predicates:');
  for (const usage of printPredicates()) console.log(`  ${usage}`);
  console.log('');
  console.log('  Positions count printed words. A comet\'s parent star fills its low 16');
  console.log('  bits, so under any one star only 16 last words (and 4 second-to-last');
  console.log('  words) are possible.');
  console.log('');
  console.log('Examples:');
  console.log('  comet-miner -c -a -V word:-1=abyss');
  console.log('  comet-miner -c -a -n 11 -V rhyme:1,2 -V aq:137:1');
}

function parseArgs(argv) {
  const out = {
    suite: null,
    tweak: 0n,
    life: 1,
    rift: 0,
    prefix: null,
    anyStar: false,
    stars: [],
    maxWords: null,
    vanity: [],
    wordlist: english,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    switch (arg) {
      case '-h':
      case '--help':
        printHelp();
        process.exit(0);
      case '-b':
      case '--suite-b':
        out.suite = 'b';
        break;
      case '-c':
      case '--suite-c':
        out.suite = 'c';
        break;
      case '-t':
      case '--tweak':
        i += 1;
        out.tweak = argv[i];
        break;
      case '-l':
      case '--life':
        i += 1;
        out.life = Number.parseInt(argv[i], 10);
        break;
      case '-r':
      case '--rift':
        i += 1;
        out.rift = Number.parseInt(argv[i], 10);
        break;
      case '-p':
      case '--prefix':
        i += 1;
        out.prefix = parsePatpWord(argv[i]);
        break;
      case '-a':
      case '--any-star':
        out.anyStar = true;
        break;
      case '-n':
      case '--nym-words':
        i += 1;
        out.maxWords = Number(argv[i]);
        break;
      case '-V':
      case '--vanity':
        i += 1;
        out.vanity.push(argv[i]);
        break;
      case '-w':
      case '--wordlist':
        i += 1;
        try {
          out.wordlist = parseWordlist(readFileSync(argv[i], 'utf8'));
        } catch (error) {
          throw new Error(`--wordlist ${argv[i]}: ${error.message}`);
        }
        break;
      default:
        if (arg.startsWith('-')) {
          throw new Error(`unknown option: ${arg}`);
        }
        out.stars.push(parsePatpWord(arg));
        break;
    }
  }

  if (out.suite === null) {
    throw new Error('choose exactly one of --suite-b or --suite-c');
  }
  if (out.suite === 'b' && out.tweak !== 0n) {
    throw new Error('tweak is only valid with suite C');
  }
  if (out.anyStar && out.stars.length > 0) {
    throw new Error('positional stars cannot be combined with --any-star');
  }

  return out;
}

try {
  const args = parseArgs(process.argv.slice(2));
  const result = mineComet({
    suite: args.suite,
    tweak: args.tweak,
    life: args.life,
    rift: args.rift,
    prefix: args.prefix,
    stars: args.anyStar || args.stars.length === 0 ? null : new Set(args.stars),
    maxWords: args.maxWords,
    vanity: args.vanity,
    wordlist: args.wordlist,
  });
  const rendered = renderResult(result);

  console.log(`tries: ${rendered.tries}`);
  console.log(`feed: ${rendered.feed}`);
  console.log(`comet: ${rendered.comet}`);
  if (rendered.nym) console.log(`nym: ${rendered.nym}`);
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
