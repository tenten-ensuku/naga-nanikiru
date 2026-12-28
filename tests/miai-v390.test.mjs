import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import { generator } from "../scripts/naga-generator-runtime.mjs";
import { testD1 } from "./helpers/cloudflare-d1.mjs";
import { studyModelRpc } from "../cloudflare/study-model-v351.mjs";
import { cssSection } from "./helpers/app-css.mjs";

const root = new URL("../", import.meta.url);
const read = path => readFile(new URL(path, root), "utf8");
const report = JSON.parse(await read("tests/fixtures/naga-loss-v382-report.json"));
const html = await read("public/index.html");

async function modules() {
  const context = { structuredClone };
  vm.runInNewContext(await read("public/naga-generator-v44.js"), context);
  vm.runInNewContext(await read("public/miai-v389.js"), context);
  vm.runInNewContext(await read("public/miai-view-v390.js"), context);
  vm.runInNewContext(await read("public/study-model-v351.js"), context);
  return context;
}
const candidate = (type, pai, prob, logit, extra = {}) => ({ prob, logit, mjai: { type, pai, ...extra } });

test("V390 E[V] and pt loss follow Miai C's scale", async () => {
  const { MinkiruMiaiV389: miai } = await modules();
  const values = Array(64).fill(0); values[24] = 1; // -6 + 24*15/63 = -0.2857 units
  const view = miai.viewFrom({ temperature: 0.003, value_probs: values, top_k: [
    candidate("dahai", "9p", 0.8, 2.0, { tsumogiri: false }),
    candidate("dahai", "9p", 0.05, 1.0, { tsumogiri: true }),
    candidate("dahai", "C", 0.1, 0.0, { tsumogiri: false }),
    candidate("reach_dahai", "C", 0.05, -1.0, { tsumogiri: false })
  ] });
  assert.equal(view.ev, Math.round(-0.2857142857 * 13.3333333333 * 100) / 100);
  assert.equal(view.actions[0].pai, "9p");
  assert.equal(view.actions[0].prob, 85, "tsumogiri and tedashi of one tile are one action");
  assert.equal(view.actions[0].loss, 0);
  const chun = view.actions.find(action => action.type === "dahai" && action.pai === "C");
  assert.equal(chun.loss, Math.round(2 * 0.003 * 13.3333333333 * 100) / 100);
  assert.equal(miai.viewFrom({ top_k: [] }), null);
});

test("V390 calls, riichi, kan and ron reach NAGA's shapes for Miai C", async () => {
  const { MinkiruMiaiV389: miai } = await modules();
  assert.deepEqual({ ...miai.huroRowFrom({ top_k: [
    candidate("none", undefined, 0.6, 1),
    candidate("chi", "7p", 0.3, 0, { consumed: ["8p", "9p"] }),
    candidate("chi", "8p", 0.05, 0, { consumed: ["7p", "9p"] }),
    candidate("chi", "9p", 0.03, 0, { consumed: ["7p", "8p"] }),
    candidate("pon", "7p", 0.02, 0, { consumed: ["7p", "7p"] })
  ] }) }, { 0: 6000, 1: 3000, 2: 500, 3: 300, 4: 200 });

  const copy = structuredClone(report);
  const kyoku = copy.pred[1];
  const other = kyoku.findIndex(entry => entry.info?.msg?.type === "dahai" && entry.info.msg.actor !== 2);
  kyoku[other].huro = { 2: [{ 0: 9000, 4: 1000 }, { 0: 9900, 4: 100 }, { 0: 9500, 4: 500 }] };
  const { events, sources } = miai.seatEvents(copy, 2);
  const results = events.map((event, position) => {
    const source = sources[position];
    if (source && source.k === 1 && source.i === other) return { acted: true, temperature: 0.002, value_probs: null, top_k: [candidate("pon", event.pai, 0.7, 2, { consumed: [event.pai, event.pai] }), candidate("none", undefined, 0.3, 1)] };
    if (event.type === "tsumo" && event.actor === 2) return { acted: true, temperature: 0.002, top_k: [candidate("reach_dahai", "P", 0.9, 3, { tsumogiri: false }), candidate("dahai", "P", 0.1, 1, { tsumogiri: false })] };
    return { acted: false, top_k: [] };
  });
  const augmented = miai.augmentReport(copy, 2, results, sources);
  assert.deepEqual({ ...augmented.pred[1][other].huro[2][3] }, { 0: 3000, 4: 7000 });
  assert.equal(augmented.pred[1][other].miai_view.actions[0].type, "pon");

  const call = generator.sceneCandidate(augmented, { reportId: "fixture", tw: 2, ts: 1, tv: other });
  assert.equal(call.decisionType, "call");
  assert.equal(call.models.at(-1).name, "Miai C");
  assert.equal(call.callRecommendedActions.at(-1), "call");
  assert.equal(call.miai.actions[0].type, "pon");

  const discard = generator.sceneCandidate(augmented, { reportId: "fixture", tw: 2, ts: 1, tv: 19 });
  assert.equal(discard.models.at(-1).riichi, true, "Miai's riichi is its recommendation");
  assert.equal(discard.reach.at(-1), 9000);
  assert.equal(discard.miai.actions[0].type, "reach_dahai");
});

test("V390 the Miai card compares the answer like Miai's viewer", async () => {
  const context = await modules();
  const view = context.MinkiruMiaiViewV390;
  const question = { decisionType: "discard", models: [{ name: "ニシキ" }, { name: "Miai C" }], miai: { ev: -0.4, actions: [
    { type: "dahai", pai: "9p", consumed: [], prob: 88.9, loss: 0 },
    { type: "dahai", pai: "C", consumed: [], prob: 10.1, loss: 0.1 },
    { type: "reach_dahai", pai: "C", consumed: [], prob: 1, loss: 0.62 }
  ] } };
  assert.deepEqual([...view.barIndices(question)], [0]);
  assert.deepEqual([...view.barModels(question).map(model => model.index)], [0]);
  const differ = view.markup(question, { choice: { tile: "ji7", riichi: false }, actual: { tile: "pin9", riichi: false } });
  assert.match(differ, /Miai C/);
  assert.match(differ, /E\[V\] = −0\.4pt/);
  assert.match(differ, /あなた：不一致/);
  assert.match(differ, /▲0\.1pt/);
  assert.match(differ, /≠/);
  assert.match(differ, /<em>当時<\/em>/);
  const same = view.markup(question, { choice: { tile: "pin9", riichi: false } });
  assert.match(same, /あなた：一致/);
  assert.match(same, /miai-sep-v390" aria-hidden="true">=/);
  assert.match(view.markup(question, { choice: { tile: "ji7", riichi: true } }), /▲0\.6pt/);
  assert.equal(view.markup({ models: [] }, {}), "");
  const call = { decisionType: "call", miai: { ev: 0, actions: [{ type: "chi", pai: "7p", consumed: ["8p", "9p"], prob: 70, loss: 0 }, { type: "none", pai: null, consumed: [], prob: 30, loss: 0.3 }] } };
  assert.match(view.markup(call, { choice: { call: "pass" } }), /スルー[\s\S]*▲0\.3pt/);
  assert.match(view.markup(call, { choice: { call: "call:1" } }), /あなた：一致/);
  assert.equal(view.callCode({ type: "chi", pai: "8p", consumed: ["7p", "9p"] }), 2);
});

test("V390 Miai C is a book grading basis; old tables are widened without losing rows", async () => {
  const { MinkiruStudyModelV351: study } = await modules();
  assert.ok(study.names.includes("Miai C"));
  const db = testD1();
  try {
    for (const id of ["owner", "alice"]) db.sqlite.prepare("INSERT INTO profiles(id,display_name) VALUES(?,?)").run(id, id);
    db.sqlite.prepare("INSERT INTO collections(id,owner_id,title,share_slug,visibility,published_at) VALUES('book','owner','book','book','public','2026-10-14')").run();
    db.sqlite.prepare("INSERT INTO collection_study_models(collection_id,default_model) VALUES('book','アナンタ')").run();
    db.sqlite.prepare("INSERT INTO study_model_preferences(user_id,collection_id,model) VALUES('alice','book','ウロボロス')").run();
    assert.throws(() => db.sqlite.prepare("UPDATE study_model_preferences SET model='Miai C'").run(), /CHECK/);
    const rpc = (name, actor, model) => studyModelRpc(name, { p_share_slug: "book", ...(model !== undefined ? { p_model: model } : {}) }, { db, actor: { id: actor } });
    assert.deepEqual(await rpc("get_collection_study_model", "alice"), { default_model: "アナンタ", preferred_model: "ウロボロス" });
    await rpc("save_collection_study_model", "alice", "Miai C");
    await rpc("set_collection_default_model", "owner", "Miai C");
    assert.deepEqual(await rpc("get_collection_study_model", "alice"), { default_model: "Miai C", preferred_model: "Miai C" });
    assert.throws(() => db.sqlite.prepare("UPDATE study_model_preferences SET model='unknown'").run(), /CHECK/);
    assert.equal(db.sqlite.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE name LIKE '%_v390'").get().n, 0);
  } finally { db.close(); }
});

test("V390 screens show Miai as its card and keep NAGA bars", async () => {
  assert.match(html, /<script src="miai-view-v390\.js\?v=\d+"><\/script>/);
  assert.match(html, /return window\.MinkiruMiaiViewV390\.barIndices\(SCENE, priorityIndicesV16\(\)\);/);
  assert.match(html, /models: window\.MinkiruMiaiViewV390\.barModels\(SCENE\), probabilities/);
  assert.match(html, /<div class="answer-models-v350">\$\{modelCards\}<\/div>\$\{miaiPanel\}\$\{lossPanel\}/);
  assert.match(html, /\$\{playerCallCard\}\$\{historicalCallCard\}\$\{miaiCallPanel\}/);
  assert.match(html, /return `\$\{target\}\$\{graph\}\$\{miai\}`;/);
  assert.match(await read("public/miai-v389.js"), /\{ withOutcome: true \}/);
  assert.match(cssSection("miai-v389"), /\.miai-view-v390/);
});

test('V391 extraction offers Miai C beside the NAGA types and turns on MiAi when it is chosen', async () => {
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.match(html, /reported\.length && !reported\.some\(name => window\.MinkiruMiaiViewV390\.isMiai\(name\)\) \? \[\.\.\.reported, miaiName\] : reported/);
  assert.match(html, /window\.MinkiruMiaiViewV390\.isMiai\(selectedGeneratorModelNamesV46\(\)\[0\]\) && !generatorReportV44\?\.miai\) \{\s*persistGeneratorFormDraftV157\(\);\s*void runMiaiAnalysisV396\(\);/);
  assert.match(html, /generatorMiaiV389 = generatorMiaiV389 \|\| force \|\| window\.MinkiruMiaiViewV390\.isMiai\(selectedGeneratorModelNamesV46\(\)\[0\]\);/);
});

test('V391 preview with Miai C frames its pick and keeps NAGA bars for reference', async () => {
  const context = {};
  vm.createContext(context);
  vm.runInContext(await readFile(new URL('../public/naga-board-v248.js', import.meta.url), 'utf8'), context);
  const scene = { hand: { tiles: ['man1', 'man2', 'pin9'], draw: 'sou1' } };
  const svg = context.NagaBoardV248.recommendationsMarkup(scene, { models: [{ name: 'ニシキ', index: 0, recommendation: 'man1' }], probabilities: { man1: [60], man2: [30], pin9: [10] }, selectedModel: 5, reference: { name: 'Miai C', recommendation: 'pin9' } });
  assert.match(svg, /表示モデル：Miai C/);
  assert.match(svg, /data-recommendation-bar="0"/);
  assert.equal(context.NagaBoardV248.recommendationsMarkup(scene, { models: [{ name: 'ニシキ', index: 0 }], selectedModel: 5 }), '');
});

test('V392 Miai C discard probability fills the hand tile and labels the top choice', async () => {
  const context = {};
  vm.createContext(context);
  vm.runInContext(await readFile(new URL('../public/naga-generator-v44.js', import.meta.url), 'utf8'), context);
  vm.runInContext(await readFile(new URL('../public/miai-view-v390.js', import.meta.url), 'utf8'), context);
  const view = context.MinkiruMiaiViewV390;
  const question = { miai: { actions: [{ type: 'dahai', pai: '9m', prob: 70 }, { type: 'reach_dahai', pai: '9m', prob: 19 }, { type: 'dahai', pai: '9p', prob: 11 }, { type: 'none', prob: 0 }] } };
  assert.equal(JSON.stringify(view.discardShares(question)), JSON.stringify({ man9: 89, pin9: 11 }));
  assert.match(view.tileGauge(question, 'man9'), /--miai-gauge:89\.0%/);
  assert.doesNotMatch(view.tileGauge(question, 'man9'), /miai-gauge-label-v392/);
  assert.doesNotMatch(view.tileGauge(question, 'pin9'), /miai-gauge-label-v392/);
  assert.equal(view.tileGauge(question, 'sou1'), '');
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.match(html, /\$\{face\}\$\{miaiGauge\}\$\{recommendations\}/);
  assert.match(await readFile(new URL('../public/dora-sheen-v333.js', import.meta.url), 'utf8'), /'\.miai-gauge-wrap-v392','\.naga-tile-recommendations-v312'/);
  assert.match(await readFile(new URL('../public/hand-tray-v379.js', import.meta.url), 'utf8'), /miai-gauge-wrap-v392/);
});

test("V393 a call offer on a discard that ended the kyoku (ron) is not extracted", () => {
  const copy = JSON.parse(JSON.stringify(report));
  const kyoku = copy.pred[1];
  const other = kyoku.findIndex(entry => entry.info?.msg?.type === "dahai" && entry.info.msg.actor !== 2);
  kyoku[other].huro = { 2: [{ 0: 1000, 4: 9000 }, { 0: 1000, 4: 9000 }, { 0: 1000, 4: 9000 }] };
  const kept = generator.sceneCandidate(copy, { reportId: "fixture", tw: 2, ts: 1, tv: other });
  assert.equal(kept.discardEndedKyoku, false);
  assert.ok(generator.extractBadMoves(copy, 2, { reportId: "fixture" }).some(c => c.decisionType === "call" && c.tv === other));
  copy.pred[1] = kyoku.slice(0, other + 1);
  const ended = generator.sceneCandidate(copy, { reportId: "fixture", tw: 2, ts: 1, tv: other });
  assert.equal(ended.discardEndedKyoku, true);
  assert.ok(!generator.extractBadMoves(copy, 2, { reportId: "fixture" }).some(c => c.decisionType === "call" && c.tv === other));
});

test('V394 the detail card explains the grading-basis model, NAGA or Miai', async () => {
  const context = {};
  vm.createContext(context);
  vm.runInContext(await readFile(new URL('../public/naga-generator-v44.js', import.meta.url), 'utf8'), context);
  vm.runInContext(await readFile(new URL('../public/miai-view-v390.js', import.meta.url), 'utf8'), context);
  const view = context.MinkiruMiaiViewV390;
  const question = {
    decisionType: 'discard',
    models: [{ name: 'ニシキ', recommendation: 'man9' }, { name: 'Miai C', recommendation: 'man9' }],
    probabilities: { man9: [62, 96.9], pin9: [28.8, 3.1], man2: [0, 0] },
    miai: { ev: 8.6, actions: [{ type: 'dahai', pai: '9m', prob: 96.9, loss: 0 }, { type: 'dahai', pai: '9p', prob: 3.1, loss: 0.1 }] }
  };
  const naga = view.basisMarkup(question, 0, { choice: { tile: 'man2' }, actual: { tile: 'pin9' } });
  assert.match(naga, /model-view-v394/);
  assert.match(naga, /ニシキ.*第一推奨/);
  assert.match(naga, /あなた：不一致.*推奨度 0\.0%/);
  assert.match(naga, /62\.0%/);
  assert.match(naga, /<em>当時<\/em>/);
  const miai = view.basisMarkup(question, 1, { choice: { tile: 'man2' }, actual: { tile: 'pin9' } });
  assert.doesNotMatch(miai, /model-view-v394/);
  assert.match(miai, /E\[V\] = 8\.6pt/);
  assert.match(miai, /確率0\.1%未満/);
  assert.equal(view.modelMarkup({ ...question, decisionType: 'call' }, 0), '');
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.match(html, /\? "推奨を閉じる" : "推奨を見る"/);
  assert.match(html, /gauges: window\.MinkiruMiaiViewV390\.has\(candidate\)/);
  assert.match(html, /MinkiruMiaiViewV390\.basisMarkup\(SCENE, state\.judgeModel/);
});

test('V394 "全AI不一致" keeps only discards that differ from every model and is the recommended default', async () => {
  const plain = tile => ({ aka1: 'man5', aka2: 'pin5', aka3: 'sou5' })[tile] || tile;
  const all = generator.extractBadMoves(report, 2, { reportId: 'fixture', detectionLevel: 'all', modelNames: ['ニシキ'] }).filter(c => c.decisionType === 'discard');
  const unanimous = generator.extractBadMoves(report, 2, { reportId: 'fixture', detectionLevel: 'unanimous', modelNames: ['ニシキ'] }).filter(c => c.decisionType === 'discard' && !c.decisionMismatchModels.length);
  assert.ok(unanimous.every(c => c.models.every(m => plain(m.recommendation) !== plain(c.actualDiscard))));
  assert.equal(unanimous.length, all.filter(c => c.models.every(m => plain(m.recommendation) !== plain(c.actualDiscard))).length);
  assert.throws(() => generator.extractBadMoves(report, 2, { detectionLevel: 'none' }), /unanimous/);
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.match(html, /unanimous: \{ label: "全AI不一致"/);
  assert.match(html, /\$\{value === "unanimous" \? '<small>おすすめ<\/small>/);
  assert.match(html, /<legend>参考モデル<\/legend>/);
  assert.doesNotMatch(html, /<legend>NAGAタイプ<\/legend>/);
});

test('V395 the NAGA model card lists discards NAGA rated with a loss, even at 0%', async () => {
  const candidate = JSON.parse(JSON.stringify(generator.sceneCandidate(report, { reportId: 'fixture', tw: 2, ts: 1, tv: 19 })));
  const context = {};
  vm.createContext(context);
  for (const file of ['../public/naga-generator-v44.js', '../public/naga-loss-v382.js', '../public/miai-view-v390.js']) vm.runInContext(await readFile(new URL(file, import.meta.url), 'utf8'), context);
  const text = context.MinkiruMiaiViewV390.modelMarkup(candidate, 2, { choice: { tile: 'sou3' }, actual: { tile: candidate.actualDiscard } }).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  assert.match(text, /あなた：不一致 ▲0\.99pt/);
  assert.match(text, /ji5 打 29\.4% ▲0\.03pt/);
  assert.match(text, /man3 打 0\.0% ▲0\.66pt/);
  assert.match(text, /sou3 打 あなた 0\.0% ▲0\.99pt/);
});

test('V396 MiAi runs from a button with a progress bar and the form is four numbered steps', async () => {
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.doesNotMatch(html, /id="generatorMiaiV389"/);
  assert.match(html, /id="generatorMiaiButtonV396">MiAiで解析する<\/button>/);
  assert.match(html, /role="progressbar" aria-label="MiAiの解析の進み具合"/);
  for (const title of ['対局を選ぶ', '作成する問題', 'MiAiでも解析する', '抽出条件']) assert.match(html, new RegExp(`<h4 class="gen-step-title-v396"><b>\\d</b>${title}`));
  assert.match(html, /addEventListener\("click", \(\) => void runMiaiAnalysisV396\(\)\)/);
  assert.match(html, /・残り約\$\{formatSecondsV396\(remaining\)\}/);
  const miai = await readFile(new URL('../public/miai-v389.js', import.meta.url), 'utf8');
  assert.match(miai, /remainingMs: remaining \/ \(speed \* count\), rough: busy === 0/);
});

test('V397 reference models are shown when the URL is entered, before extraction', async () => {
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  const lookup = html.slice(html.indexOf('async function lookupGeneratorPlayersV388()'), html.indexOf('async function analyzeGeneratorUrlV44('));
  assert.match(lookup, /setGeneratorPlayersV46\(report, preferred\);[\s\S]*renderGeneratorModelFiltersV46\(report, chosenModels\.length \? chosenModels : null\);/);
  assert.match(html, /NAGA URLを入れると、その対局で使えるモデルが表示されます。/);
});

test('V398 call and riichi graphs draw Miai C beside the NAGA models in yellow-green', async () => {
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.equal((html.match(/judgmentMarkup\(SCENE, \{models: \(SCENE\.models \|\| \[\]\)\.map\(\(model, index\) => \(\{\.\.\.model, index\}\)\)/g) || []).length, 2);
  assert.match(html, /analyzed\.has\(model\.name\) \|\| \(window\.MinkiruMiaiViewV390\.isMiai\(model\) && window\.MinkiruMiaiViewV390\.has\(candidate\)\)/);
  const context = { window: {} }; context.globalThis = context; vm.createContext(context);
  vm.runInContext(await readFile(new URL('../public/naga-board-v248.js', import.meta.url), 'utf8'), context);
  const board = context.NagaBoardV248 || context.window.NagaBoardV248;
  const question = { decisionType: 'call', callTile: '5m', models: [{ name: 'ニシキ' }, { name: 'Miai C' }], callOptions: [{ code: 0, values: [90, 30] }, { code: 4, values: [10, 70] }], callRecommendedActions: ['pass', 'call'], callRecommendedCodes: [0, 4], callPredictionAvailable: [true, true] };
  const graph = board.judgmentMarkup(question, { models: question.models.map((model, index) => ({ ...model, index })), selectedModel: 0 });
  assert.match(graph, /data-judgment-model="1"[^>]*fill="#a9d47c"/);
  assert.match(graph, /<i style="background:#a9d47c"><\/i>Miai C/);
  const miaiGraph = board.judgmentMarkup(question, { models: question.models.map((model, index) => ({ ...model, index })), selectedModel: 1 });
  assert.match(miaiGraph, /<span>Miai C<\/span>/);
});

test('V399 dora in other players\' melds shine too, while river tiles stay plain', async () => {
  const source = await readFile(new URL('../public/naga-board-v248.js', import.meta.url), 'utf8');
  assert.match(source, /out\+=scene\.players\.map\(p=>playerMarkup\(p,doraFace\)\)\.join\(''\);/);
  assert.match(source, /\$\{v\.riichi\?sideways\(v\.tile,x,y\):face\(v\.tile,x,y\)\}/);
});

test('V403 the extraction conditions choose the bad-move basis, loss by default', async () => {
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.match(html, /<legend>悪手の基準<\/legend>/);
  assert.match(html, /\$\{generatorBasisMarkupV403\(\)\}\$\{generatorDetectionMarkupV300\(\)\}/);
  assert.match(html, /basis: selectedGeneratorBasisV403\(\),\n          judgeModels: [^\n]*\n          modelNames: selectedGeneratorModelNamesV46\(\)\n        \};/);
  assert.match(html, /barProbabilities\(candidate, candidate\.detectionBasis === "raw" \? "raw" : "adj"\)/);
});

test('V401 the answer board shows the Miai gauge whenever the question has Miai data', async () => {
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.match(html, /gaugeIndex === index && window\.MinkiruMiaiViewV390\.has\(SCENE\) \? window\.MinkiruMiaiViewV390\.tileGauge\(SCENE, tile\)/);
});

test('V404 loss steps narrow 全AI不一致 by every AI\'s own bad-move line', async () => {
  const report = JSON.parse(await readFile(new URL('../output/miai-v389/augmented-v390-seat2.json', import.meta.url), 'utf8').catch(() => 'null'));
  const fixture = JSON.parse(await readFile(new URL('./fixtures/naga-loss-v382-report.json', import.meta.url), 'utf8'));
  const scene = generator.sceneCandidate(fixture, { reportId: 'fixture', tw: 2, ts: 1, tv: 19 });
  assert.deepEqual(JSON.parse(JSON.stringify(generator.lossLineLosses(scene))).map(item => [item.name, item.line]), [['ニシキ', 0.6], ['アナンタ', 0.6], ['ウロボロス', 0.43]]);
  const discard = { decisionType: 'discard', actualDiscard: 'man1', actualDiscardNaga: '1m', models: [{ name: 'ニシキ' }, { name: 'Miai C' }],
    lossEvaluation: { models: [{ lossPtThreshold: 0.6 }, null], tiles: { man1: [{ lossPt: 0.7 }, null] } },
    miai: { index: 1, model: 'Miai C', actions: [{ type: 'dahai', pai: '1m', loss: 0.3 }, { type: 'reach_dahai', pai: '1m', loss: 0.25 }] } };
  assert.deepEqual(JSON.parse(JSON.stringify(generator.lossLineLosses(discard))), [{ name: 'ニシキ', line: 0.6, loss: 0.7 }, { name: 'Miai C', line: 0.2, loss: 0.3 }]);
  assert.equal(generator.lossLineLosses({ ...discard, actualReach: true }).at(-1).loss, 0.25);
  assert.throws(() => generator.extractBadMoves(fixture, 2, { reportId: 'fixture', detectionLevel: 'line3' }), /line05, line1, line2, or line4/);
  if (report) {
    const count = level => generator.extractBadMoves(report, 2, { reportId: 'fixture', detectionLevel: level }).filter(c => c.decisionType === 'discard').length;
    const counts = ['unanimous', 'line05', 'line1', 'line2', 'line4'].map(count);
    assert.deepEqual(counts, [...counts].sort((a, b) => b - a));
    assert.ok(counts[0] > counts[2]);
  }
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  for (const label of ['AIと違う手すべて', '小さなミスまで', '大きな悪手だけ', '大悪手だけ']) assert.match(html, new RegExp(`label: "${label}"`));
  assert.match(html, /<legend>どのくらいのミスから出題する？<\/legend>/);
  assert.match(html, /node\.textContent = `\$\{count\}問`;/);
});

test('V405 the loss steps can be judged by chosen AIs only (e.g. only ウロボロス)', async () => {
  const fixture = JSON.parse(await readFile(new URL('./fixtures/naga-loss-v382-report.json', import.meta.url), 'utf8'));
  const scene = generator.sceneCandidate(fixture, { reportId: 'fixture', tw: 2, ts: 1, tv: 19 });
  assert.deepEqual(JSON.parse(JSON.stringify(generator.lossLineLosses(scene, ['ウロボロス']))).map(item => item.name), ['ウロボロス']);
  assert.equal(generator.lossLineLosses(scene, []).length, 3);
  const report = JSON.parse(await readFile(new URL('../output/miai-v389/augmented-v390-seat2.json', import.meta.url), 'utf8').catch(() => 'null'));
  if (report) {
    const count = judgeModels => generator.extractBadMoves(report, 2, { reportId: 'fixture', detectionLevel: 'unanimous', judgeModels }).filter(c => c.decisionType === 'discard').length;
    assert.ok(count(['ウロボロス']) > count([]));
  }
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.match(html, /判定に使うAI<small>外したAIは判定に使いません<\/small>/);
  assert.match(html, /judgeModels: selectedGeneratorBasisV403\(\) === "raw" \? \[\] : selectedGeneratorJudgesV405\(\),/);
  assert.match(html, /判定に使うAIは1つ以上選んでください。/);
});

test('V406 Miai questions carry their kyoku log and open in Miai\'s viewer with seat labels', async () => {
  const report = JSON.parse(await readFile(new URL('../output/miai-v389/augmented-v390-seat2.json', import.meta.url), 'utf8').catch(() => 'null'));
  const context = { window: {} }; context.globalThis = context; vm.createContext(context);
  vm.runInContext(await readFile(new URL('../public/miai-view-v390.js', import.meta.url), 'utf8'), context);
  const view = context.MinkiruMiaiViewV390 || context.window.MinkiruMiaiViewV390;
  assert.equal(view.reviewUrl({ miai: { actions: [] } }), '');
  const url = view.reviewUrl({ miai: { log: { kyoku: '[[0,0,0],[25000,25000,25000,25000]]', seat: 2, hanchan: true } } });
  const game = JSON.parse(decodeURIComponent(url.split('?url=')[1]));
  assert.ok(url.startsWith('https://riichi.miai.moe/?url='));
  assert.deepEqual(game.name, ['対面', '上家', '★あなた', '下家']);
  assert.equal(game.rule.disp, '般南喰赤');
  if (report) {
    const candidate = generator.extractBadMoves(report, 2, { reportId: 'fixture', detectionLevel: 'unanimous' }).find(c => c.miai);
    assert.equal(candidate.miai.log.kyoku, report.custom_haihu[candidate.ts]);
    assert.equal(candidate.miai.log.seat, 2);
  }
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.match(html, /id="miaiSourceLinkV406"[^>]*hidden>/);
  assert.match(html, /<b class="source-badge-v406 is-naga" aria-hidden="true">NAGA<\/b>/);
});

test('V407 the creator picks Miai A, B or C, each explained, and the analysis uses that style', async () => {
  const context = { window: {}, navigator: {}, location: { href: 'http://x/' }, structuredClone }; context.globalThis = context; vm.createContext(context);
  vm.runInContext(await readFile(new URL('../public/miai-v389.js', import.meta.url), 'utf8'), context);
  vm.runInContext(await readFile(new URL('../public/miai-view-v390.js', import.meta.url), 'utf8'), context);
  const miai = context.MinkiruMiaiV389 || context.window.MinkiruMiaiV389;
  const view = context.MinkiruMiaiViewV390 || context.window.MinkiruMiaiViewV390;
  assert.deepEqual(['A', 'B', 'C'].map(bot => miai.BOTS[bot].name), ['Miai A', 'Miai B', 'Miai C']);
  assert.equal(miai.ptPerUnit('C'), 12500 * 16 / (1.5 * 10000));
  assert.equal(miai.ptPerUnit('B'), 12500 * 19 / (1.5 * 10000));
  const report = { naga_types: { 0: 'ニシキ' }, pred: [] };
  assert.equal(miai.augmentReport(report, 0, [], [], 'A').miai.model, 'Miai A');
  assert.equal(miai.augmentReport(report, 0, [], [], 'A').naga_types[1], 'Miai A');
  assert.ok(['Miai A', 'Miai B', 'Miai C'].every(name => view.isMiai(name)) && !view.isMiai('ニシキ'));
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.match(html, /<legend>解析に使うモデル<\/legend>/);
  for (const label of ['トップ狙い', 'バランス', 'ラス回避']) assert.match(html, new RegExp(`label: "${label}"`));
  assert.match(html, /bot: bot\.bot,\n\s+onProgress: showMiaiProgressV396/);
  assert.match(html, /const key = `\$\{spec\.reportId\}:\$\{seat\}:\$\{bot\.bot\}`;/);
});

test("V408 Miai A and B are book grading bases too; tables widened from the V390 list keep their rows", async () => {
  const { MinkiruStudyModelV351: study } = await modules();
  assert.ok(["Miai A", "Miai B", "Miai C"].every(name => study.names.includes(name)));
  const db = testD1();
  try {
    for (const id of ["owner", "alice"]) db.sqlite.prepare("INSERT INTO profiles(id,display_name) VALUES(?,?)").run(id, id);
    db.sqlite.prepare("INSERT INTO collections(id,owner_id,title,share_slug,visibility,published_at) VALUES('book','owner','book','book','public','2026-10-14')").run();
    const v390 = "'ニシキ','ヒバカリ','カガシ','アナンタ','ウロボロス','ガンマ','オメガ','Miai C'";
    db.sqlite.exec(`DROP TABLE study_model_preferences; DROP TABLE collection_study_models;
      CREATE TABLE collection_study_models (collection_id TEXT PRIMARY KEY REFERENCES collections(id) ON DELETE CASCADE,default_model TEXT NOT NULL CHECK(default_model IN (${v390})));
      CREATE TABLE study_model_preferences (user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,collection_id TEXT NOT NULL REFERENCES collections(id) ON DELETE CASCADE,model TEXT NOT NULL CHECK(model IN (${v390})),PRIMARY KEY(user_id,collection_id));`);
    db.sqlite.prepare("INSERT INTO collection_study_models(collection_id,default_model) VALUES('book','Miai C')").run();
    db.sqlite.prepare("INSERT INTO study_model_preferences(user_id,collection_id,model) VALUES('alice','book','ウロボロス')").run();
    const rpc = (name, actor, model) => studyModelRpc(name, { p_share_slug: "book", ...(model !== undefined ? { p_model: model } : {}) }, { db, actor: { id: actor } });
    assert.deepEqual(await rpc("get_collection_study_model", "alice"), { default_model: "Miai C", preferred_model: "ウロボロス" });
    await rpc("save_collection_study_model", "alice", "Miai A");
    await rpc("set_collection_default_model", "owner", "Miai B");
    assert.deepEqual(await rpc("get_collection_study_model", "alice"), { default_model: "Miai B", preferred_model: "Miai A" });
    assert.throws(() => db.sqlite.prepare("UPDATE study_model_preferences SET model='Miai Z'").run(), /CHECK/);
  } finally { db.close(); }
});

test('V409 the answer screen shows 削除 (not 整理) only to managers and deletes like the list', async () => {
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.match(html, /id="currentManageButton"[^>]*hidden>削除<\/button>/);
  assert.match(html, /document\.getElementById\("currentManageButton"\)\.hidden = !canDeleteQuestionV47\(question\);/);
  assert.match(html, /await deleteQuestionFromListV357\(index, event\.currentTarget\);\n\s+if \(isTrashedV16\(question\)\) showMenuV16\("my"\);/);
});

test('V410 riichi decisions keep both the dama and riichi loss, and grading uses the one chosen', async () => {
  const zero = () => Array(37).fill(null);
  const table = (dama, riichi) => [[dama, riichi]];
  const adjD = zero(), adjR = zero(), lossD = zero(), lossR = zero(), confD = zero(), confR = zero();
  adjD[12] = 9000; adjR[12] = 100; lossD[12] = 0; lossR[12] = 400; confD[12] = 0; confR[12] = 9900;
  const action = { dahai_adj: table(adjD, adjR), dahai_loss: table(lossD, lossR), dahai_bad_conf: table(confD, confR) };
  const report = { eval_info: { types: { 0: { bad_rule: { loss_ge: 0.02, conf_ge: 0.95 }, pt_mult: 30 } } } };
  const evaluation = generator.lossEvaluation(report, action, {}, [], 1).evaluation;
  const entry = evaluation.tiles['pin4'][0];
  assert.equal(entry.lossPt, 0);
  assert.deepEqual(JSON.parse(JSON.stringify(entry.variants)), { dama: { lossPt: 0, conf: 0, bad: false }, riichi: { lossPt: 1.2, conf: 99, bad: true } });
  const context = { window: {}, localStorage: { getItem: () => null, setItem() {} } }; context.globalThis = context; vm.createContext(context);
  vm.runInContext(await readFile(new URL('../public/naga-loss-v382.js', import.meta.url), 'utf8'), context);
  const loss = context.MinkiruNagaLossV382;
  const question = { models: [{ name: 'ニシキ' }], probabilities: { 'pin4': [90] }, adjustedProbabilities: { 'pin4': [90] }, lossEvaluation: evaluation };
  assert.deepEqual([...loss.badFlags(question, 'pin4', 1, false)], [false]);
  assert.deepEqual([...loss.badFlags(question, 'pin4', 1, true)], [true]);
  assert.deepEqual([...loss.badFlags(question, 'pin4', 1)], [false]);
  assert.match(loss.markup(question, { selected: 'pin4', riichi: true }), /pin4をリーチで切った場合[\s\S]*1\.20pt[\s\S]*損失悪手/);
  const candidate = { models: [{ name: 'ニシキ' }], lossEvaluation: evaluation, actualDiscard: 'pin4', actualReach: true };
  assert.equal(generator.lossLineLosses(candidate, [])[0].loss, 1.2);
});

test('V411 a zero loss is shown as 0 in the NAGA model list and the Miai list', async () => {
  const context = { window: {}, localStorage: { getItem: () => null, setItem() {} } }; context.globalThis = context; vm.createContext(context);
  vm.runInContext(await readFile(new URL('../public/naga-loss-v382.js', import.meta.url), 'utf8'), context);
  vm.runInContext(await readFile(new URL('../public/miai-view-v390.js', import.meta.url), 'utf8'), context);
  const view = context.MinkiruMiaiViewV390;
  const question = { decisionType: 'discard', models: [{ name: 'ニシキ', recommendation: 'pin4' }], probabilities: { pin4: [90], man1: [10] }, adjustedProbabilities: { pin4: [90] },
    lossEvaluation: { models: [{ lossPtThreshold: 0.6 }], tiles: { pin4: [{ lossPt: 0, bad: false }], man1: [{ lossPt: 1.5, bad: true }] } } };
  const html = view.modelMarkup(question, 0, { choice: { tile: 'man1' } });
  assert.match(html, /90\.0%<\/span><span class="miai-loss-v390">0\.00pt</);
  assert.match(html, /▲1\.50pt/);
  const miai = view.markup({ decisionType: 'discard', miai: { ev: 0, actions: [{ type: 'dahai', pai: '4p', prob: 90, loss: 0 }, { type: 'dahai', pai: '1m', prob: 10, loss: 0.8 }] } }, { choice: { tile: 'man1' } });
  assert.match(miai, /0\.0pt/);
});

test('V412 the Miai link passes NAGA\'s one-kyoku log as the log list, not wrapped again', async () => {
  const context = { window: {} }; context.globalThis = context; vm.createContext(context);
  vm.runInContext(await readFile(new URL('../public/miai-view-v390.js', import.meta.url), 'utf8'), context);
  const view = context.MinkiruMiaiViewV390;
  const entry = [[0, 0, 0], [25000, 25000, 25000, 25000], [46], [], [11], [], [], [12], [], [], [13], [], [], [14], [], [], ['流局']];
  const game = url => JSON.parse(decodeURIComponent(url.split('?url=')[1]));
  const wrapped = game(view.reviewUrl({ miai: { log: { kyoku: JSON.stringify([entry]), seat: 0 } } }));
  assert.equal(wrapped.log.length, 1);
  assert.deepEqual(wrapped.log[0][0], [0, 0, 0]);
  const bare = game(view.reviewUrl({ miai: { log: { kyoku: JSON.stringify(entry), seat: 0 } } }));
  assert.deepEqual(bare.log[0][0], [0, 0, 0]);
});

test('V413 calls follow every judging AI and, on the loss steps, Miai\'s loss for the call made', async () => {
  const report = JSON.parse(await readFile(new URL('../output/miai-v389/augmented-v390-seat2.json', import.meta.url), 'utf8').catch(() => 'null'));
  if (!report) return;
  const calls = (level, judgeModels = []) => generator.extractBadMoves(report, 2, { reportId: 'fixture', detectionLevel: level, judgeModels, modelNames: ['ニシキ'] }).filter(c => c.decisionType === 'call');
  const all = calls('unanimous');
  assert.equal(all.length, 3);
  assert.ok(all.every(c => c.decisionMismatchModels.length === c.models.length));
  assert.equal(calls('line05').length, 2);
  assert.equal(calls('line1').length, 1);
  assert.equal(calls('line4').length, 1);
  assert.equal(calls('line4', ['ウロボロス']).length, calls('unanimous', ['ウロボロス']).length);
  const raw = generator.extractBadMoves(report, 2, { reportId: 'fixture', detectionLevel: 'all', basis: 'raw', modelNames: ['ニシキ'] }).filter(c => c.decisionType === 'call');
  assert.ok(raw.every(c => c.decisionMismatchModels.length === 1));
});
