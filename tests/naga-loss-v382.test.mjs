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

test("V382 scoring uses NAGA loss bad moves when present and 5% otherwise", async () => {
  const loss = await lossModule();
  const question = candidate();
  assert.deepEqual([...loss.badFlags(question, "man3")], [false, true, true]);
  assert.deepEqual([...loss.badFlags(question, "pin9")], [false, false, false]);
  assert.equal(loss.usesLossRule(question), true);
  const legacy = { models: [{}, {}], probabilities: { man1: [3, 40] } };
  assert.deepEqual([...loss.badFlags(legacy, "man1")], [true, false]);
  assert.equal(loss.usesLossRule(legacy), false);
});

test("V382 bars default to loss-corrected and the choice is remembered", async () => {
  const storage = new Map();
  const loss = await lossModule(storage);
  const question = candidate();
  assert.equal(loss.mode(), "adj");
  assert.equal(loss.barProbabilities(question), question.adjustedProbabilities);
  loss.setMode("raw");
  assert.equal(storage.get("minkiru:naga-bar-mode-v382"), "raw");
  assert.equal(loss.barProbabilities(question), question.probabilities);
  assert.equal((await lossModule(storage)).mode(), "raw");
  assert.equal(loss.barProbabilities({ probabilities: { man1: [1] } }, "adj").man1[0], 1);
});

test("V382 answer panel shows the toggle and predicted loss per model", async () => {
  const loss = await lossModule();
  const question = candidate();
  const markup = loss.markup(question, { selected: "man3", actual: "ji7", indices: [0, 1, 2], tileLabel: tile => tile });
  assert.match(markup, /data-naga-bar-mode-v382="adj" aria-pressed="true">損失補正/);
  assert.match(markup, /data-naga-bar-mode-v382="raw" aria-pressed="false">補正前（素）/);
  assert.match(markup, /0\.57pt<\/b><\/span>/);
  assert.match(markup, /0\.93pt<\/b><span class="naga-loss-bad-v382">損失悪手/);
  assert.equal(loss.markup({ models: [{}], probabilities: {} }, { selected: "man1" }), "");
});

test("V382 index wires bars, scoring, panel and toggle through the shared module", () => {
  assert.match(html, /<script src="naga-loss-v382\.js\?v=\d+"><\/script>/);
  assert.equal((html.match(/MinkiruNagaLossV382\.badFlags\(/g) || []).length, 3);
  assert.doesNotMatch(html, /filter\(value => value <= 5\)/);
  assert.match(html, /probabilities: window\.MinkiruNagaLossV382\.barProbabilities\(SCENE\)/);
  assert.match(html, /probabilities: window\.MinkiruNagaLossV382\.barProbabilities\(candidate\)/);
  assert.match(html, /<div class="answer-models-v350">\$\{modelCards\}<\/div>\$\{lossPanel\}/);
  assert.match(html, /closest\?\.\("\[data-naga-bar-mode-v382\]"\)/);
  assert.ok(cssSectionOrder().includes("naga-loss-v382"));
  assert.match(cssSection("naga-loss-v382"), /\.naga-loss-toggle-v382 button\[aria-pressed="true"\]/);
});
