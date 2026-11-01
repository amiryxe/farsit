/** Throughput: unique words (cold, no memo) and running text (with memo). */
import { readFileSync } from 'node:fs';
import { Core } from '../src/core';
import { DATA } from '../src/generated/data';
import { transliterate } from '../src/index';

let t = performance.now();
const core = new Core(DATA);
console.log(`model init: ${(performance.now() - t).toFixed(1)} ms`);

const words = readFileSync('data/lexicon.tsv', 'utf8').split('\n').slice(0, 20000).map((l) => l.split('\t')[0]).filter(Boolean);
for (let i = 0; i < 2000; i++) core.word(words[i]); // warm-up
let ms = Infinity; // best of 5 rounds
for (let r = 0; r < 5; r++) { t = performance.now(); for (const w of words) core.word(w); ms = Math.min(ms, performance.now() - t); }
console.log(`unique words: ${Math.round((words.length / ms) * 1000).toLocaleString()} words/s (${((ms * 1000) / words.length).toFixed(1)} µs/word)`);

// running text: frequent words repeat (Zipf), the memo makes them free
const text = Array.from({ length: 200000 }, (_, i) => words[Math.floor(Math.pow(Math.random(), 3) * words.length)]).join(' ');
t = performance.now();
transliterate(text);
ms = performance.now() - t;
console.log(`running text: ${Math.round((200000 / ms) * 1000).toLocaleString()} words/s`);
