import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import { generator } from "../scripts/naga-generator-runtime.mjs";
import { cssSection, cssSectionOrder } from "./helpers/app-css.mjs";

const root = new URL("../", import.meta.url);
const report = JSON.parse(await readFile(new URL("tests/fixtures/naga-loss-v382-report.json", root), "utf8"));
const html = await readFile(new URL("public/index.html", root), "utf8");

async function lossModule(storage = new Map()) {
  const context = { localStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) } };
  vm.runInNewContext(await readFile(new URL("public/naga-loss-v382.js", root), "utf8"), context);
  return context.MinkiruNagaLossV382;
}

const candidate = () => generator.sceneCandidate(report, { reportId: "fixture", tw: 2, ts: 1, tv: 19 });

test("V382 generation keeps raw bars and adds NAGA 1.3 loss-corrected bars", () => {
  const question = candidate();
  assert.equal(question.decisionType, "discard");
  assert.equal(question.actualDiscard, "ji7");
  // Values below were read from NAGA viewer 1.3.28 (evalDahai) for this scene.
  assert.deepEqual([...question.probabilities.ji5], [80.14, 29.71, 29.4]);
  assert.deepEqual([...question.adjustedProbabilities.ji5], [53.24, 43.72, 43.46]);
  assert.deepEqual([...question.adjustedProbabilities.pin9], [8.11, 2.63, 2.64]);
  assert.deepEqual(JSON.parse(JSON.stringify(question.lossEvaluation.models)), [
    { lossPtThreshold: 0.6, confThreshold: 95, evalVersion: "20261208" },
    { lossPtThreshold: 0.6, confThreshold: 95, evalVersion: "20261207" },
    { lossPtThreshold: 0.43, confThreshold: 95, evalVersion: "20261207" }
  ]);
  // loss 0.0190 x pt_mult 30 = 0.57pt, below 0.6pt: not a bad move for ニシキ.
  assert.deepEqual(JSON.parse(JSON.stringify(question.lossEvaluation.tiles.man3)), [
    { lossPt: 0.57, conf: 99.6, bad: false },
    { lossPt: 0.93, conf: 100, bad: true },
    { lossPt: 0.66, conf: 100, bad: true }
  ]);
  assert.ok(JSON.stringify(question).length < 20000, "payload stays far below the 100KB question limit");
});

test("V382 reports without loss data keep the previous payload shape", () => {
  const plain = structuredClone(report);
  for (const entry of plain.pred[1]) for (const key of ["dahai_adj", "dahai_loss", "dahai_bad_conf"]) delete entry[key];
  const question = generator.sceneCandidate(plain, { reportId: "fixture", tw: 2, ts: 1, tv: 19 });
  assert.equal(question.adjustedProbabilities, undefined);
  assert.equal(question.lossEvaluation, undefined);
});

test("V403 scoring uses NAGA's loss rule when the model has loss data, else the 5% rule", async () => {
  const loss = await lossModule();
  const question = candidate();
  const expected = tile => [...question.models].map((_model, index) => {
    const entry = question.lossEvaluation.models?.[index] ? loss.tileLoss(question, tile, index) : null;
    return entry ? Boolean(entry.bad) : Number(question.probabilities?.[tile]?.[index] ?? 0) <= 5;
  });
  for (const tile of ["man3", "pin9", "ji5", "ji7"]) assert.deepEqual([...loss.badFlags(question, tile)], expected(tile), tile);
  assert.equal(loss.usesLossRule(question), true);
  const legacy = { models: [{}, {}], probabilities: { man1: [3, 40] } };
  assert.deepEqual([...loss.badFlags(legacy, "man1")], [true, false]);
  assert.equal(loss.usesLossRule(legacy), false);
});

test("V403 bars default to the loss-corrected recommendation and the choice is remembered", async () => {
  const storage = new Map([["minkiru:naga-bar-mode-v382", "raw"]]);
  const loss = await lossModule(storage);
  const question = candidate();
  assert.equal(loss.mode(), "adj");
  assert.equal(loss.barProbabilities(question), question.adjustedProbabilities);
  loss.setMode("raw");
  assert.equal(storage.get("minkiru:naga-bar-mode-v403"), "raw");
  assert.equal(loss.barProbabilities(question), question.probabilities);
  assert.equal((await lossModule(storage)).mode(), "raw");
  assert.equal(loss.barProbabilities({ probabilities: { man1: [1] } }, "adj").man1[0], 1);
});

test("V382 answer panel shows the toggle and predicted loss per model", async () => {
  const loss = await lossModule();
  const question = candidate();
  const markup = loss.markup(question, { selected: "man3", actual: "ji7", indices: [0, 1, 2], tileLabel: tile => tile });
  assert.match(markup, /data-naga-bar-mode-v382="adj" aria-pressed="true">損失補正<\/button><button type="button" data-naga-bar-mode-v382="raw" aria-pressed="false">従来/);
  assert.match(markup, /正誤もこの基準で判定。損失評価のないモデルは推奨率5％以下/);
  assert.match(markup, /0\.57pt<\/b><\/span>/);
  assert.match(markup, /0\.93pt<\/b><span class="naga-loss-bad-v382">損失悪手/);
  assert.equal(loss.markup({ models: [{}], probabilities: {} }, { selected: "man1" }), "");
});

test("V382 index wires bars, scoring, panel and toggle through the shared module", () => {
  assert.match(html, /<script src="naga-loss-v382\.js\?v=\d+"><\/script>/);
  assert.equal((html.match(/MinkiruNagaLossV382\.badFlags\(/g) || []).length, 3);
  assert.doesNotMatch(html, /filter\(value => value <= 5\)/);
  assert.match(html, /probabilities: window\.MinkiruNagaLossV382\.barProbabilities\(SCENE\)/);
  assert.match(html, /probabilities: window\.MinkiruNagaLossV382\.barProbabilities\(candidate, candidate\.detectionBasis === "raw" \? "raw" : "adj"\)/);
  assert.match(html, /<div class="answer-models-v350">\$\{modelCards\}<\/div>\$\{miaiPanel\}\$\{lossPanel\}/);
  assert.match(html, /closest\?\.\("\[data-naga-bar-mode-v382\]"\)/);
  assert.ok(cssSectionOrder().includes("naga-loss-v382"));
  assert.match(cssSection("naga-loss-v382"), /\.naga-loss-toggle-v382 button\[aria-pressed="true"\]/);
});

test("V403 bulk extraction uses the loss basis by default and the classic gap when asked", () => {
  const entry = report.pred[1][19];
  // NAGA viewer 1.3.28 evalFlag levels for this decision: ニシキ 0, others same as top (-1).
  assert.deepEqual([0, 1, 2].map(model => generator.lossDetectionLevel(report, entry, model)), [0, -1, -1]);
  const options = (level, basis = "raw") => ({ reportId: "8ba7535807702d00330c21dbf4a6dc694b924d67975af50f65139b9625bdcc63v2_2", detectionLevel: level, basis, modelNames: ["ニシキ"] });
  const at19 = list => list.some(candidate => candidate.ts === 1 && candidate.tv === 19);
  // Loss basis (default): ニシキ level 0 → only "all".
  const lossOptions = level => { const value = options(level); delete value.basis; return value; };
  assert.equal(at19(generator.extractBadMoves(report, 2, lossOptions("all"))), true);
  assert.equal(at19(generator.extractBadMoves(report, 2, lossOptions("many"))), false);
  assert.equal(at19(generator.extractBadMoves(report, 2, lossOptions("few"))), false);
  assert.equal(generator.extractBadMoves(report, 2, lossOptions("all")).find(candidate => candidate.ts === 1 && candidate.tv === 19).detectionBasis, "loss");
  assert.throws(() => generator.extractBadMoves(report, 2, options("all", "other")), /basis must be loss or raw/);
  // Classic: ニシキ 白 80.14% vs actual 中 19.5% → gap over 50 points, but not under 5%.
  assert.equal(at19(generator.extractBadMoves(report, 2, options("all"))), true);
  assert.equal(at19(generator.extractBadMoves(report, 2, options("many"))), true);
  assert.equal(at19(generator.extractBadMoves(report, 2, options("normal"))), true);
  assert.equal(at19(generator.extractBadMoves(report, 2, options("few"))), false);
  const legacy = structuredClone(report);
  delete legacy.eval_info;
  assert.equal(generator.lossDetectionLevel(legacy, legacy.pred[1][19], 0), null);
});

test("V383 loss levels follow the viewer: 損失悪手 3, corrected gap .5 → 2, .2 → 1", () => {
  const rules = { eval_info: { types: { 0: { bad_rule: { loss_ge: 0.02, conf_ge: 0.95 } } } } };
  const entry = (real, best) => ({ eval_real: [real], dahai_adj: [[[best, ...Array(36).fill(null)], null]] });
  assert.equal(generator.lossDetectionLevel(rules, entry([0, 10000, 0, 0], 10000), 0), -1);
  assert.equal(generator.lossDetectionLevel(rules, entry([100, 0, 9500, 200], 9000), 0), 3);
  assert.equal(generator.lossDetectionLevel(rules, entry([3000, 0, 9000, 300], 9000), 0), 2);
  assert.equal(generator.lossDetectionLevel(rules, entry([6000, 0, 9000, 100], 9000), 0), 1);
  assert.equal(generator.lossDetectionLevel(rules, entry([8000, 0, 9000, 100], 9000), 0), 0);
  assert.equal(generator.lossDetectionLevel(rules, entry([100, 0, 9500, 200, 0], 9000), 0), 2, "an explicit flag overrides the rule");
});
