#!/usr/bin/env node
// `npm run bench`: misura precisione e richiamo di VibeWarden sui segreti, con un corpus generato al momento.
// Esce con 1 se c'è anche un solo errore, così si può usare in CI.
import { buildCorpus } from '../test/bench/corpus.ts';
import { evaluate, formatReport } from '../test/bench/evaluate.ts';

const report = await evaluate(buildCorpus());
console.log(formatReport(report));
if (report.falsePositives > 0 || report.falseNegatives > 0) process.exitCode = 1;
