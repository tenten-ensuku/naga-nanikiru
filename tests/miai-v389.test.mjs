import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import { generator } from "../scripts/naga-generator-runtime.mjs";
import { cssSection, cssSectionOrder } from "./helpers/app-css.mjs";

const root = new URL("../", import.meta.url);
const report = JSON.parse(await readFile(new URL("tests/fixtures/naga-loss-v382-report.json", root), "utf8"));
const html = await readFile(new URL("public/index.html", root), "utf8");
const worker = await readFile(new URL("cloudflare/worker.mjs", root), "utf8");

async function miai() {
  const context = { structuredClone };
  vm.runInNewContext(await readFile(new URL("public/miai-v389.js", root), "utf8"), context);
  return context.MinkiruMiaiV389;
}

// A fake Miai answer: every decision prefers 白 (P), with a little on 9筒.
function fakeResults(events) {
  return events.map(() => ({ acted: true, top_k: [
    { prob: 0.7, mjai: { type: "dahai", pai: "P", tsumogiri: false } },
    { prob: 0.1, mjai: { type: "dahai", pai: "P", tsumogiri: true } },
    { prob: 0.2, mjai: { type: "reach_dahai", pai: "9p", tsumogiri: false } }
  ] }));
}

test("V389 MiAi sees only the chosen seat and splits work by kyoku", async () => {
  const api = await miai();
  const { events, sources } = api.seatEvents(report, 2);
  assert.equal(events[0].type, "start_game");
  const starts = events.filter(event => event.type === "start_kyoku");
  assert.ok(starts.length >= 1);
  starts.forEach(event => event.tehais.forEach((hand, seat) => assert.equal(hand.every(tile => tile === "?"), seat !== 2)));
  events.filter(event => event.type === "tsumo" && event.actor !== 2).forEach(event => assert.equal(event.pai, "?"));
  assert.equal(events.at(-1).type, "end_kyoku");
  const all = api.kyokuChunks(events, sources);
  assert.equal(all.length, starts.length);
  all.forEach(chunk => { assert.equal(events[chunk[0]].type, "start_kyoku"); assert.equal(events[chunk.at(-1)].type, "end_kyoku"); });
  assert.equal(api.kyokuChunks(events, sources, 1).length, 1);
  assert.equal(api.kyokuChunks(events, sources, 99).length, 0);
  assert.equal(api.workerCount(true), 1);
});

test("V389 Miai C becomes one more model for bars, scoring and extraction", async () => {
  const api = await miai();
  const { events, sources } = api.seatEvents(report, 2);
  const augmented = api.augmentReport(report, 2, fakeResults(events), sources);
  assert.equal(report.naga_types["3"], undefined, "the fetched report is not changed");
  assert.equal(augmented.naga_types["3"], "Miai C");
  assert.ok(augmented.miai.decisions > 0);
  const detail = api.detailFrom(fakeResults([0])[0]);
  assert.equal(detail.detail[0][31], 8000);
  assert.equal(detail.detail[1][9 + 8], 2000);
  const question = generator.sceneCandidate(augmented, { reportId: "fixture", tw: 2, ts: 1, tv: 19 });
  assert.deepEqual([...question.models.map(model => model.name)], ["ニシキ", "アナンタ", "ウロボロス", "Miai C"]);
  assert.equal(question.probabilities.ji5.at(-1), 80);
  assert.equal(question.probabilities.pin9.at(-1), 20);
  const miaiOnly = generator.extractBadMoves(augmented, 2, { detectionLevel: "few", modelNames: ["Miai C"], reportId: "fixture" });
  assert.ok(miaiOnly.some(candidate => candidate.ts === 1 && candidate.tv === 19), "ji7 differs from Miai's 白");
});

test("V389 the creator chooses MiAi, the model is login-only, and credits are shown", async () => {
  assert.match(html, /<script src="miai-v389\.js\?v=\d+"><\/script>/);
  assert.match(html, /id="generatorMiaiV389"/);
  assert.match(html, /Miai Mahjong<\/a> by nanomena/);
  assert.match(html, /href="\/miai\/2613\/NOTICE\.html"/);
  assert.match(html, /withMiaiV389\(report, spec, preferredSeat, spec\.ts\)/);
  assert.match(html, /withMiaiV389\(report, spec, seat, null\)/);
  assert.match(html, /miai: Boolean\(document\.getElementById\("generatorMiaiV389"\)\?\.checked\)/);
  assert.match(html, /"Miai C": "model-miai"/);
  assert.match(html, /if \(!window\.MinkiruStudyModelV351\.names\.includes\(event\.detail\.model\)\) return;/);
  assert.match(worker, /url\.pathname===MIAI_MODEL_PATH/);
  assert.match(worker, /async function miaiModel\(request,env\)\{\n  const session=await sessionFor\(request,env\);requireActor\(session\?\.actor\);/);
  const notice = await readFile(new URL("public/miai/2613/NOTICE.html", root), "utf8");
  assert.match(notice, /Miai Mahjong by nanomena/);
  assert.match(notice, /https:\/\/riichi\.miai\.moe\//);
  assert.match(await readFile(new URL("public/miai/2613/MODEL-LICENSE.txt", root), "utf8"), /Miai Model License/);
  assert.ok(cssSectionOrder().includes("miai-v389"));
  assert.match(cssSection("miai-v389"), /\.model-miai/);
});
