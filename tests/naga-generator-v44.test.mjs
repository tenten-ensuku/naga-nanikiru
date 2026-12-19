import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import test from "node:test";

const moduleUrl = new URL("../public/naga-generator-v44.js", import.meta.url);

async function loadApi() {
  const source = await readFile(moduleUrl, "utf8");
  const sandbox = { URL, URLSearchParams, console };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(source, sandbox, { filename: "naga-generator-v44.js" });
  assert.ok(sandbox.NagaGeneratorV44);
  return sandbox.NagaGeneratorV44;
}

test("NAGA detection uses recommendation differences, strict 5%, normalized red tiles and the selected model", async () => {
  const api = await loadApi();
  const samples = [
    [500, 9500], [499, 9501], [4000, 6000], [4001, 5999],
    [2500, 7500], [2501, 7499], [100, 100], [5000, 5000]
  ];
  const report = {reportId:"levels",naga_types:{0:"ニシキ",1:"カガシ"},pred:[samples.map(([actual,best], i) => {
    const row = Array(34).fill(0); row[4]=actual; row[5]=best;
    const matched = Array(34).fill(0); matched[4]=10000;
    return discardPrediction(0,"5mr",[i===6?"5m":"6m","5m"],[row,matched]);
  })]};
  const find = level => Array.from(api.extractBadMoves(report,0,{detectionLevel:level,modelNames:["ニシキ"]}),c=>c.tv);
  assert.deepEqual(find("all"),[0,1,2,3,4,5,7]);
  assert.deepEqual(find("many"),[0,1,2,4,5]);
  assert.deepEqual(find("normal"),[0,1,4]);
  assert.deepEqual(find("few"),[1]);
  for (const level of ["all","many","normal","few"]) {
    assert.equal(api.extractBadMoves(report,0,{detectionLevel:level,modelNames:["カガシ"]}).length,0);
  }
  delete report.pred[0][1].dahai_pred[0];
  assert.deepEqual(find("few"),[]);
  assert.throws(()=>api.normalizeExtractionOptions({detectionLevel:"unknown"}),/detectionLevel/);
});

test("NAGA detection does not truncate at the old extraction limit and still includes call and riichi disagreements", async () => {
  const api = await loadApi();
  const row=Array(34).fill(0);row[4]=400;row[5]=9600;
  const match=Array(34).fill(0);match[4]=10000;
  const entries=Array.from({length:105},()=>discardPrediction(0,"5m",["6m"],[row]));
  entries.push({...msg("dahai",{actor:1,pai:"5p"}),huro:{0:[{0:4000,4:6000}]}});
  entries.push(discardPrediction(0,"5m",["5m"],[match],{reach:[8000]}));
  entries.push(msg("dahai",{actor:0,pai:"5m"}));
  const report={reportId:"uncapped",naga_types:{0:"ニシキ"},pred:[entries]};
  for (const level of ["all","many","normal","few"]) {
    const found=api.extractBadMoves(report,0,{detectionLevel:level,modelNames:["ニシキ"]});
    assert.equal(found.length,107);
    assert.ok(found.some(c=>c.tv===105&&c.decisionType==="call"));
    assert.ok(found.some(c=>c.tv===106&&c.decisionMismatchModels.includes("ニシキ")));
  }
});

function msg(type, fields = {}) {
  return { info: { msg: { type, ...fields } } };
}

function startKyoku(tehais = [
  ["1m", "2m", "3m", "4m", "5m", "6m", "7m", "8m", "9m", "E", "S", "W", "N"],
  ["1p", "2p", "3p", "4p", "5p", "6p", "7p", "8p", "9p", "P", "F", "C", "1s"],
  ["2s", "3s", "4s", "5s", "6s", "7s", "8s", "9s", "1m", "2m", "3m", "4m", "5m"],
  ["6m", "7m", "8m", "9m", "1p", "2p", "3p", "4p", "5p", "6p", "7p", "8p", "9p"]
]) {
  return msg("start_kyoku", {
    tehais,
    dora_marker: "3m"
  });
}

function discardPrediction(actor, realDahai, predictions, rows, fields = {}) {
  return {
    info: {
      msg: {
        type: "tsumo",
        actor,
        pai: "5p",
        real_dahai: realDahai,
        pred_dahai: predictions,
        reached: false,
        ...fields
      }
    },
    dahai_pred: rows
  };
}

test("parses old and new URLs to one canonical scene and dedupe base", async () => {
  const api = await loadApi();
  const oldUrl = "https://naga.dmv.nico/htmls/abc_123v2_2.html?tw=3&ts=2&tv=72";
  const newerUrl = "https://naga.dmv.nico/htmls/report_viewer.html?report_id=abc_123v2_2&tv=72&ts=2&tw=3";
  const old = api.parseNagaUrl(oldUrl);
  const newer = api.parseNagaUrl(newerUrl);
  assert.deepEqual(
    { reportId: old.reportId, tw: old.tw, ts: old.ts, tv: old.tv },
    { reportId: "abc_123v2_2", tw: 3, ts: 2, tv: 72 }
  );
  assert.equal(old.canonicalSceneUrl, newer.canonicalSceneUrl);
  assert.equal(old.dedupeBase, newer.dedupeBase);
  assert.equal(old.dedupeKey, newer.dedupeKey);
  assert.match(old.canonicalSceneUrl, /report_viewer\.html\?report_id=abc_123v2_2&tw=3&ts=2&tv=72/);
  assert.equal(api.parseNagaUrl("https://naga.dmv.nico/htmls/report_viewer.html?report_id=abc").tw, null);
  // V384: NAGA's report_viewer_v2.html links name the same report and scene.
  const v2 = api.parseNagaUrl("https://naga.dmv.nico/htmls/report_viewer_v2.html?report_id=abc_123v2_2&tw=3&ts=2&tv=72");
  assert.equal(v2.reportId, "abc_123v2_2");
  assert.equal(v2.canonicalSceneUrl, newer.canonicalSceneUrl);
  assert.equal(v2.dedupeKey, newer.dedupeKey);
  assert.throws(() => api.parseNagaUrl("https://naga.dmv.nico/htmls/report_viewer_v2.html"), /report id/);
});

test("rejects non-NAGA domains, invalid paths, and invalid report ids", async () => {
  const api = await loadApi();
  assert.throws(() => api.parseNagaUrl("https://example.com/htmls/abc.html"), /non-NAGA/);
  assert.throws(() => api.parseNagaUrl("https://naga.dmv.nico/reports/abc.json"), /unsupported/);
  assert.throws(() => api.parseNagaUrl("https://naga.dmv.nico/htmls/report_viewer.html?report_id=../secret"), /invalid/);
  assert.throws(() => api.parseNagaUrl("https://naga.dmv.nico.evil/htmls/abc.html"), /non-NAGA/);
});

test("converts suited, honor, and red tiles to app codes and standard indexes", async () => {
  const api = await loadApi();
  assert.equal(api.tileToAppCode("1m"), "man1");
  assert.equal(api.tileToAppCode("9p"), "pin9");
  assert.equal(api.tileToAppCode("7s"), "sou7");
  assert.equal(api.tileToAppCode("E"), "ji1");
  assert.equal(api.tileToAppCode("C"), "ji7");
  assert.equal(api.tileToAppCode("5mr"), "aka1");
  assert.equal(api.tileToAppCode("5pr"), "aka2");
  assert.equal(api.tileToAppCode("5sr"), "aka3");
  assert.equal(api.tileIndex("5mr"), api.tileIndex("5m"));
  assert.equal(api.tileIndex("5pr"), 13);
  assert.equal(api.tileIndex("5sr"), 22);
  assert.equal(api.tileIndex("E"), 27);
  assert.equal(api.tileIndex("C"), 33);
  assert.equal(api.tileToAppCode("11m"), null);
  assert.equal(api.tileIndex("not-a-tile"), null);
});

test("orders model names by numeric naga_types keys", async () => {
  const api = await loadApi();
  assert.deepEqual(Array.from(api.modelNames({ naga_types: { "2": "カガシ", "0": "ニシキ", "1": "ヒバカリ" } })), [
    "ニシキ",
    "ヒバカリ",
    "カガシ"
  ]);
});

test("builds a q41-like discard candidate with percentage probabilities and raw reach", async () => {
  const api = await loadApi();
  const rows = [
    Array(34).fill(0),
    Array(34).fill(0),
    Array(34).fill(0)
  ];
  rows[0][4] = 500;
  rows[1][4] = 2500;
  rows[2][4] = 5000;
  rows[0][21] = 9500;
  rows[1][21] = 8000;
  rows[2][21] = 7000;
  const report = {
    reportId: "q41report",
    naga_types: { "0": "ニシキ", "1": "ヒバカリ", "2": "カガシ" },
    player_info: { name: ["A", "B", "C", "D"] },
    pred: [[
      startKyoku(),
      discardPrediction(3, "5m", ["4s", "4s", "4s"], rows, { reach: [7217, 4644, 4780] })
    ]]
  };
  const candidate = api.sceneCandidate(report, {
    reportId: "q41report",
    tw: 3,
    ts: 0,
    tv: 1
  });
  assert.equal(candidate.decisionType, "discard");
  assert.equal(candidate.actualDiscard, "man5");
  assert.equal(candidate.models[0].recommendation, "sou4");
  assert.deepEqual(Array.from(candidate.actualDiscardProbability), [5, 25, 50]);
  assert.equal(candidate.probabilities.man5[0], 5);
  assert.deepEqual(Array.from(candidate.reach), [7217, 4644, 4780]);
  assert.equal(candidate.needsScreenshot, true);
  assert.equal(candidate.image, null);
  assert.equal(candidate.images, null);
  assert.match(candidate.id, /^q41report\|3\|0\|1\|discard$/);
});

test("marks the discard predicted directly from a call as an original-mask scene", async () => {
  const api = await loadApi();
  const rows = [Array(34).fill(0)];
  rows[0][8] = 1000;
  const report = {
    reportId: "immediate-call-report",
    naga_types: { "0": "ニシキ" },
    player_info: { name: ["A", "B", "C", "D"] },
    pred: [[
      startKyoku(),
      {
        info: {
          msg: {
            type: "chi",
            actor: 0,
            pai: "3m",
            consumed: ["1m", "2m"],
            real_dahai: "9m",
            pred_dahai: ["9m"]
          }
        },
        dahai_pred: rows
      }
    ]]
  };
  const candidate = api.sceneCandidate(report, { reportId: "immediate-call-report", tw: 0, ts: 0, tv: 1 });
  assert.equal(candidate.decisionType, "discard");
  assert.equal(candidate.predictionType, "chi");
  assert.equal(candidate.immediateCallDiscard, true);
  assert.equal(candidate.handMaskMode, "original-with-meld-overlay");
  assert.equal(candidate.melds.length, 1);
  assert.equal(candidate.handBeforeMeld.length, 13);
  assert.equal(candidate.handBeforeDraw.length, 11);
  assert.equal(candidate.actualDiscard, "man9");
});

test("records the previous meld count when generating a second-call discard question", async () => {
  const api = await loadApi();
  const rows = [Array(34).fill(0)];
  rows[0][8] = 1000;
  const entries = [
    startKyoku([["1m", "2m", "3m", "4m", "4m", "5m", "6m", "7m", "8m", "9m", "E", "S", "W"], ["1p", "2p", "3p", "4p", "5p", "6p", "7p", "8p", "9p", "P", "F", "C", "1s"], ["2s", "3s", "4s", "5s", "6s", "7s", "8s", "9s", "1m", "2m", "3m", "4m", "5m"], ["6m", "7m", "8m", "9m", "1p", "2p", "3p", "4p", "5p", "6p", "7p", "8p", "9p"]]),
    msg("chi", { actor: 0, pai: "3m", consumed: ["1m", "2m"] }),
    msg("dahai", { actor: 0, pai: "3m" }),
    msg("tsumo", { actor: 1, pai: "1p" }),
    {
      info: { msg: { type: "pon", actor: 0, pai: "4m", consumed: ["4m", "4m"], real_dahai: "5m", pred_dahai: ["5m"] } },
      dahai_pred: rows
    }
  ];
  const report = {
    reportId: "second-call-report",
    naga_types: { "0": "ニシキ" },
    player_info: { name: ["A", "B", "C", "D"] },
    pred: [entries]
  };
  const candidate = api.sceneCandidate(report, { reportId: "second-call-report", tw: 0, ts: 0, tv: 4 });
  assert.equal(candidate.immediateCallDiscard, true);
  assert.equal(candidate.immediateCallPreviousMeldCount, 1);
  assert.equal(candidate.handBeforeMeld.length, 10);
  assert.equal(candidate.handBeforeDraw.length, 8);
  const slots = api.displayConcealedHandSlots(candidate, tiles => [...tiles]);
  assert.equal(slots.length, 10);
  assert.equal(slots.filter(tile => tile == null).length, 2);
});

test("preserves original slots and inserts holes for immediate pon, chi, and daiminkan", async () => {
  const api = await loadApi();
  const tileOrder = [
    ...Array.from({ length: 9 }, (_, index) => `man${index + 1}`),
    ...Array.from({ length: 9 }, (_, index) => `pin${index + 1}`),
    ...Array.from({ length: 9 }, (_, index) => `sou${index + 1}`),
    "ji1", "ji2", "ji3", "ji4", "ji5", "ji6", "ji7"
  ];
  const orderMap = new Map(tileOrder.map((tile, index) => [tile, index]));
  orderMap.set("aka1", orderMap.get("man5"));
  orderMap.set("aka2", orderMap.get("pin5"));
  orderMap.set("aka3", orderMap.get("sou5"));
  const normalSort = tiles => [...tiles].sort((left, right) => (orderMap.get(left) ?? 99) - (orderMap.get(right) ?? 99));

  const sortedPierrePonSlots = api.displayConcealedHandSlots({
    decisionType: "discard",
    predictionType: "pon",
    handBeforeMeld: ["pin6", "man4", "man7", "man5", "pin2", "pin6", "pin6", "pin4", "man2", "pin5", "aka1", "pin7", "pin2"],
    melds: [{ type: "pon", pai: "pin2", consumed: ["pin2", "pin2"] }]
  }, normalSort);
  assert.deepEqual(sortedPierrePonSlots, ["man2", "man4", "man5", "aka1", "man7", null, null, "pin4", "pin5", "pin6", "pin6", "pin6", "pin7"]);
  assert.equal(sortedPierrePonSlots.length, 13);
  assert.equal(sortedPierrePonSlots.filter(tile => tile == null).length, 2);
  assert.equal(sortedPierrePonSlots.filter(Boolean).filter(tile => tile === "pin2").length, 0);

  const ponSlots = api.displayConcealedHandSlots({
    decisionType: "discard",
    predictionType: "pon",
    handBeforeMeld: ["man1", "man2", "man3", "man4", "man5", "pin9", "man6", "man7", "man8", "man9", "sou1", "sou2", "pin9"],
    melds: [{ type: "pon", pai: "pin9", consumed: ["pin9", "pin9"] }]
  });
  assert.equal(ponSlots.length, 13);
  assert.equal(ponSlots.filter(tile => tile == null).length, 2);
  assert.deepEqual(ponSlots, ["man1", "man2", "man3", "man4", "man5", null, "man6", "man7", "man8", "man9", "sou1", "sou2", null]);

  const chiSlots = api.displayConcealedHandSlots({
    decisionType: "discard",
    predictionType: "chi",
    handBeforeMeld: ["man1", "man4", "man5", "man6", "pin1", "pin2", "pin3", "sou1", "sou2", "sou3", "ji1", "ji2", "ji3"],
    melds: [{ type: "chi", pai: "man3", consumed: ["man4", "man5"] }]
  });
  assert.equal(chiSlots.length, 13);
  assert.equal(chiSlots.filter(tile => tile == null).length, 2);
  assert.deepEqual(chiSlots, ["man1", null, null, "man6", "pin1", "pin2", "pin3", "sou1", "sou2", "sou3", "ji1", "ji2", "ji3"]);

  const daiminkanSlots = api.displayConcealedHandSlots({
    decisionType: "discard",
    predictionType: "daiminkan",
    handBeforeMeld: ["sou9", "sou9", "sou9", "man1", "man2", "man3", "man4", "man5", "man6", "pin1", "pin2", "pin3", "ji1"],
    melds: [{ type: "daiminkan", pai: "sou9", consumed: ["sou9", "sou9", "sou9"] }]
  });
  assert.equal(daiminkanSlots.length, 13);
  assert.equal(daiminkanSlots.filter(tile => tile == null).length, 3);
  assert.deepEqual(daiminkanSlots.slice(0, 4), [null, null, null, "man1"]);

  const legacyPostCallPon = {
    decisionType: "discard",
    actualDiscard: "sou3",
    // Old synchronized rows omitted handBeforeMeld and kept only the
    // 11 concealed tiles remaining after the pon.
    handBeforeDraw: ["man1", "man2", "man3", "man4", "man5", "man6", "man7", "man8", "man9", "sou1", "sou2"],
    melds: [{ type: "pon", pai: "pin9", consumed: ["pin9", "pin9"] }]
  };
  const legacySlots = api.displayConcealedHandSlots(legacyPostCallPon, normalSort);
  assert.equal(legacySlots.length, 13);
  assert.equal(legacySlots.filter(tile => tile == null).length, 2);
  assert.deepEqual(legacySlots, [
    "man1", "man2", "man3", "man4", "man5", "man6", "man7", "man8", "man9",
    null, null, "sou1", "sou2"
  ]);
  assert.equal(legacyPostCallPon.handBeforeDraw.length, 11);

  const laterDrawAfterPon = { ...legacyPostCallPon, draw: "sou3" };
  assert.equal(api.displayConcealedHandSlots(laterDrawAfterPon, normalSort), null);

  const postCall = api.displayConcealedHandSlots({
    decisionType: "discard",
    predictionType: "tsumo",
    handBeforeMeld: ponSlots,
    melds: [{ type: "pon", pai: "pin9", consumed: ["pin9", "pin9"] }]
  });
  assert.equal(postCall, null);
});

test("uses the pre-call slot width for immediate second, third, and fourth melds", async () => {
  const api = await loadApi();
  const tileOrder = [
    ...Array.from({ length: 9 }, (_, index) => `man${index + 1}`),
    ...Array.from({ length: 9 }, (_, index) => `pin${index + 1}`),
    ...Array.from({ length: 9 }, (_, index) => `sou${index + 1}`),
    "ji1", "ji2", "ji3", "ji4", "ji5", "ji6", "ji7"
  ];
  const orderMap = new Map(tileOrder.map((tile, index) => [tile, index]));
  const normalSort = tiles => [...tiles].sort((left, right) => (orderMap.get(left) ?? 99) - (orderMap.get(right) ?? 99));
  const fill = tileOrder.slice(0, 13);

  for (const previousMeldCount of [1, 2, 3]) {
    const slotCount = 13 - previousMeldCount * 3;
    const currentTile = `pin${9 - previousMeldCount}`;
    const handBeforeMeld = fill.slice(0, slotCount);
    handBeforeMeld[1] = currentTile;
    handBeforeMeld[slotCount - 2] = currentTile;
    const usedIndexes = new Set([1, slotCount - 2]);
    const handBeforeDraw = handBeforeMeld.filter((_, index) => !usedIndexes.has(index));
    const melds = Array.from({ length: previousMeldCount + 1 }, (_, index) => ({
      type: "pon",
      pai: index === previousMeldCount ? currentTile : `ji${index + 1}`,
      consumed: index === previousMeldCount ? [currentTile, currentTile] : [`ji${index + 1}`, `ji${index + 1}`]
    }));
    const question = {
      decisionType: "discard",
      predictionType: "pon",
      handBeforeMeld,
      handBeforeDraw,
      melds
    };
    const slots = api.displayConcealedHandSlots(question, normalSort);
    assert.equal(api.immediateCallPreviousMeldCount(question), previousMeldCount);
    assert.equal(slots.length, slotCount);
    assert.equal(slots.filter(tile => tile == null).length, 2);
    assert.equal(slots.filter(tile => tile === currentTile).length, 0);
  }
});

test("repairs only legacy immediate-call hand duplicates and preserves red tiles", async () => {
  const api = await loadApi();
  const duplicatePon = {
    decisionType: "discard",
    predictionType: "pon",
    handBeforeDraw: ["pin2", "pin2", "pin2", "man1", "man2", "man3", "man4", "man5", "man6", "man7", "man8", "sou1", "sou2"],
    melds: [{ type: "pon", pai: "pin2", consumed: ["pin2", "pin2"] }]
  };
  const repairedPon = api.displayConcealedHand(duplicatePon);
  assert.equal(repairedPon.length, 11);
  assert.equal(repairedPon.filter(tile => tile === "pin2").length, 1);
  assert.equal(duplicatePon.handBeforeDraw.length, 13);

  const canonicalPon = {
    ...duplicatePon,
    handBeforeDraw: repairedPon
  };
  assert.deepEqual(api.displayConcealedHand(canonicalPon), repairedPon);

  const duplicateChiWithRed = {
    decisionType: "discard",
    predictionType: "chi",
    handBeforeDraw: ["pin4", "aka2", "pin5", "man1", "man2", "man3", "man4", "man5", "man6", "sou1", "sou2", "sou3", "ji1"],
    melds: [{ type: "chi", pai: "pin3", consumed: ["pin4", "aka2"] }]
  };
  const repairedChi = api.displayConcealedHand(duplicateChiWithRed);
  assert.equal(repairedChi.length, 11);
  assert.equal(repairedChi.includes("aka2"), false);
  assert.equal(repairedChi.filter(tile => tile === "pin4").length, 0);
  assert.equal(repairedChi.includes("pin5"), true);

  const duplicateDaiminkan = {
    decisionType: "discard",
    predictionType: "daiminkan",
    handBeforeDraw: ["sou9", "sou9", "sou9", "man1", "man2", "man3", "man4", "man5", "man6", "pin1", "pin2", "pin3", "ji1"],
    melds: [{ type: "daiminkan", pai: "sou9", consumed: ["sou9", "sou9", "sou9"] }]
  };
  assert.equal(api.displayConcealedHand(duplicateDaiminkan).length, 10);

  const duplicateMinkanAlias = {
    ...duplicateDaiminkan,
    predictionType: "minkan",
    melds: [{ type: "daiminkan", pai: "sou9", consumed: ["sou9", "sou9", "sou9"] }]
  };
  assert.equal(api.displayConcealedHand(duplicateMinkanAlias).length, 10);

  const postCallQuestion = {
    decisionType: "discard",
    predictionType: "tsumo",
    handBeforeDraw: duplicatePon.handBeforeDraw,
    melds: duplicatePon.melds
  };
  assert.equal(api.displayConcealedHand(postCallQuestion).length, 13);
});

test("marks an actual reach as a reach judgment even when model reach rates are zero", async () => {
  const api = await loadApi();
  const rows = [Array(34).fill(0), Array(34).fill(0)];
  rows[0][4] = 9000;
  rows[1][4] = 9000;
  const report = {
    reportId: "actual-reach-report",
    naga_types: { "0": "ニシキ", "1": "カガシ" },
    player_info: { name: ["A", "B", "C", "D"] },
    pred: [[
      startKyoku(),
      discardPrediction(3, "5m", ["4s", "4s"], rows, { reach: [0, 0] }),
      msg("reach", { actor: 3 }),
      msg("dahai", { actor: 3, pai: "5m" })
    ]]
  };
  const candidate = api.sceneCandidate(report, {
    reportId: "actual-reach-report",
    tw: 3,
    ts: 0,
    tv: 1
  });
  assert.equal(candidate.actualReach, true);
  assert.equal(candidate.hasRiichiJudgment, true);
});

test("handles a dahai fallback by using the previous tsumo prediction", async () => {
  const api = await loadApi();
  const rows = [Array(34).fill(0)];
  rows[0][0] = 1000;
  const report = {
    reportId: "fallback",
    naga_types: { "0": "ニシキ" },
    pred: [[
      startKyoku(),
      discardPrediction(0, "1m", ["1m"], rows),
      msg("dahai", { actor: 0, pai: "1m", p_msg: { type: "tsumo", actor: 0, pai: "5p" } })
    ]]
  };
  const candidate = api.sceneCandidate(report, { reportId: "fallback", tw: 0, ts: 0, tv: 2 });
  assert.equal(candidate.sourceTv, 1);
  assert.equal(candidate.actualDiscard, "man1");
  assert.equal(candidate.draw, "pin5");
});

test("builds huro pass/call options and infers the next actual call", async () => {
  const api = await loadApi();
  const report = {
    reportId: "q63report",
    naga_types: { "0": "ニシキ", "1": "カガシ" },
    player_info: { name: ["A", "B", "C", "D"] },
    pred: [[
      startKyoku(),
      msg("dahai", {
        actor: 0,
        pai: "5m",
        huro: undefined
      }),
      {
        info: {
          msg: {
            type: "dahai",
            actor: 0,
            pai: "5p",
            reached: false
          }
        },
        huro: {
          "2": [
            { "0": 9500, "4": 500 },
            { "0": 3000, "4": 7000 }
          ]
        }
      },
      msg("pon", { actor: 2, kind: 4, target: 0, pai: "5p", consumed: ["5p", "5p"] }),
      msg("dahai", { actor: 2, pai: "9p" })
    ]]
  };
  const candidate = api.sceneCandidate(report, { reportId: "q63report", tw: 2, ts: 0, tv: 2 });
  assert.equal(candidate.decisionType, "call");
  assert.equal(candidate.callTile, "pin5");
  assert.deepEqual(Array.from(candidate.callProbabilities.pass), [95, 30]);
  assert.deepEqual(Array.from(candidate.callProbabilities.call), [5, 70]);
  assert.deepEqual(Array.from(candidate.actualCallProbability), [5, 70]);
  assert.equal(candidate.actualCall, true);
  assert.equal(candidate.actualCallCode, 4);
  assert.deepEqual(Array.from(candidate.callRecommended), [false, true]);
});

test("builds kan choices from the separate kan prediction rows", async () => {
  const api = await loadApi();
  const report = {
    reportId: "kan-report",
    naga_types: { "0": "ニシキ", "1": "カガシ" },
    player_info: { name: ["A", "B", "C", "D"] },
    pred: [[
      startKyoku([
        ["4m", "W", "2m", "2m", "W", "5m", "8s", "6s", "7p", "3m", "8p", "W", "W"],
        ["1p", "2p", "3p", "4p", "5p", "6p", "7p", "8p", "9p", "P", "F", "C", "1s"],
        ["2s", "3s", "4s", "5s", "6s", "7s", "8s", "9s", "1m", "2m", "3m", "4m", "5m"],
        ["6m", "7m", "8m", "9m", "1p", "2p", "3p", "4p", "5p", "6p", "7p", "8p", "9p"]
      ]),
      {
        info: { msg: { type: "tsumo", actor: 0, pai: "4s", real_dahai: "?", pred_dahai: ["W", "W"] } },
        kan: [{ "0": 88, "1": 9911 }, { "0": 2735, "1": 7264 }]
      },
      msg("ankan", { actor: 0, pai: "W", consumed: ["W", "W", "W", "W"] })
    ]]
  };
  const candidate = api.sceneCandidate(report, { reportId: "kan-report", tw: 0, ts: 0, tv: 1 });
  assert.equal(candidate.decisionType, "call");
  assert.equal(candidate.predictionType, "kan");
  assert.equal(candidate.callTile, "ji3");
  assert.equal(candidate.draw, "sou4");
  assert.deepEqual(Array.from(candidate.callActionOptions, option => option.action), ["pass", "kan"]);
  assert.deepEqual(Array.from(candidate.callActionProbabilities.pass), [0.88, 27.35]);
  assert.deepEqual(Array.from(candidate.callActionProbabilities.kan), [99.11, 72.64]);
  assert.deepEqual(Array.from(candidate.callRecommendedActions), ["kan", "kan"]);
  assert.deepEqual(Array.from(candidate.models, model => model.callAction), ["kan", "kan"]);
  assert.equal(candidate.actualCallAction, "kan");
  assert.equal(candidate.actualCallCode, 6);
});

test("kakan code 2 preserves every model's probability, pass choice, and added red tile", async () => {
  const api = await loadApi();
  // Synthetic replay fixture. Code 2 is the NAGA viewer's added-kan row.
  const report = { reportId: "kakan-regression", naga_types: {0:"ニシキ",1:"ヒバカリ",2:"カガシ"}, pred: [[
    startKyoku([["1m","2m","3m","4m","5m","6m","7m","8m","9m","5p","5p","P","P"]]),
    msg("dahai", {actor:1,pai:"5p"}),
    msg("pon", {actor:0,target:1,pai:"5p",consumed:["5p","5p"]}),
    msg("dahai", {actor:0,pai:"P"}),
    {...msg("tsumo", {actor:0,pai:"5pr",real_dahai:"?"}),kan:[{0:1500,2:8500},{0:9973,2:26},{0:7961,2:2038}]},
    msg("kakan", {actor:0,pai:"5pr",consumed:["5p","5p","5p"]})
  ]] };
  const spec={reportId:report.reportId,tw:0,ts:0,tv:4};
  const c=api.sceneCandidate(report,spec);
  assert.deepEqual(Array.from(c.callActionProbabilities.kan),[85,.26,20.38]);
  assert.deepEqual(Array.from(c.callActionProbabilities.pass),[15,99.73,79.61]);
  assert.deepEqual(Array.from(c.callOptions.find(x=>x.code===0).values),[15,99.73,79.61]);
  assert.deepEqual(Array.from(c.callRecommendedActions),["kan","pass","pass"]);
  assert.equal(c.models[0].recommendationCode,7);
  assert.equal(c.callTile,"aka2");
  assert.equal(c.handValidation.valid,true);
  assert.deepEqual(Array.from(c.actualCallProbability),[85,.26,20.38]);
  // Declining the kan must not make it vanish as a choice.
  report.pred[0][5]=msg("dahai",{actor:0,pai:"5pr"});
  const passed=api.sceneCandidate(report,spec);
  assert.equal(passed.actualCallAction,"pass");
  assert.equal(passed.callTile,"pin5");
  assert.deepEqual(Array.from(passed.callActionOptions,x=>x.action),["pass","kan"]);
  // A saved discard question at this same event remains a discard question.
  report.pred[0][4].info.msg.real_dahai="5pr";
  report.pred[0][4].info.msg.pred_dahai=["5pr","5pr","5pr"];
  report.pred[0][4].dahai_pred=Array.from({length:3},()=>Array(34).fill(0));
  const discard=api.sceneCandidate(report,{...spec,decisionType:"discard"});
  assert.equal(discard.decisionType,"discard");
});

test("uses tw as the seat and never as the pred/model index", async () => {
  const api = await loadApi();
  const rows = [Array(34).fill(0), Array(34).fill(0)];
  rows[0][0] = 100;
  rows[1][0] = 200;
  const report = {
    reportId: "seat-report",
    naga_types: { "0": "M0", "1": "M1" },
    pred: [[
      startKyoku(),
      discardPrediction(3, "1m", ["1m", "2m"], rows)
    ]]
  };
  const candidate = api.sceneCandidate(report, { reportId: "seat-report", tw: 3, ts: 0, tv: 1 });
  assert.equal(candidate.playerSeat, 3);
  assert.equal(candidate.models.length, 2);
  assert.equal(candidate.models[1].recommendation, "man2");
  assert.equal(candidate.handBeforeDraw.length, 13);
});

test("replays draw, discard, calls, and kan melds while ignoring nested p_msg", async () => {
  const api = await loadApi();
  const entries = [
    startKyoku([
      ["1m", "1m", "2m", "3m", "5m", "5m", "5m", "6m", "7m", "8m", "9m", "E", "E"],
      ["1p", "2p", "3p", "4p", "5p", "6p", "7p", "8p", "9p", "P", "F", "C", "1s"],
      ["2s", "3s", "4s", "5s", "6s", "7s", "8s", "9s", "1m", "2m", "3m", "4m", "5m"],
      ["6m", "7m", "8m", "9m", "1p", "2p", "3p", "4p", "5p", "6p", "7p", "8p", "9p"]
    ]),
    msg("tsumo", { actor: 0, pai: "4m", p_msg: { type: "tsumo", actor: 0, pai: "9m" } }),
    msg("dahai", { actor: 0, pai: "1m", p_msg: { type: "pon", actor: 0, pai: "1m" } }),
    msg("pon", { actor: 0, pai: "5m", consumed: ["5m", "5m"], kind: 4 }),
    msg("dahai", { actor: 0, pai: "E" }),
    msg("ankan", { actor: 0, consumed: ["E", "E", "E", "E"], pai: "E" }),
    msg("dahai", { actor: 0, pai: "9m" })
  ];
  const beforePon = api.replayKyoku(entries, 3, 0);
  assert.equal(beforePon.hand.includes("man4"), true);
  assert.equal(beforePon.hand.filter(tile => tile === "man1").length, 1);
  assert.equal(beforePon.melds.length, 0);
  const beforeKan = api.replayKyoku(entries, 5, 0);
  assert.equal(beforeKan.melds.length, 1);
  assert.equal(beforeKan.melds[0].type, "pon");
  const afterKan = api.replayKyoku(entries, 6, 0);
  assert.equal(afterKan.melds.length, 2);
  assert.equal(afterKan.melds[1].type, "ankan");
  assert.equal(afterKan.melds[1].consumed.length, 4);
});

test("removes daiminkan tiles from the concealed hand during replay", async () => {
  const api = await loadApi();
  const entries = [
    startKyoku([
      ["P", "P", "P", "1m", "2m", "3m", "4m", "5m", "6m", "7m", "8m", "9m", "E"],
      ["1p", "2p", "3p", "4p", "5p", "6p", "7p", "8p", "9p", "P", "F", "C", "1s"],
      ["2s", "3s", "4s", "5s", "6s", "7s", "8s", "9s", "1m", "2m", "3m", "4m", "5m"],
      ["6m", "7m", "8m", "9m", "1p", "2p", "3p", "4p", "5p", "6p", "7p", "8p", "9p"]
    ]),
    msg("dahai", { actor: 1, pai: "P" }),
    msg("daiminkan", { actor: 0, pai: "P", consumed: ["P", "P", "P"] }),
    msg("tsumo", { actor: 0, pai: "2m" })
  ];

  const snapshot = api.replayKyoku(entries, 3, 0);
  assert.equal(snapshot.hand.filter(tile => tile === "ji5").length, 0);
  assert.equal(snapshot.melds.length, 1);
  assert.equal(snapshot.melds[0].type, "daiminkan");
  assert.equal(snapshot.melds[0].pai, "ji5");
  assert.deepEqual(Array.from(snapshot.melds[0].consumed), ["ji5", "ji5", "ji5"]);
});

test("replays minkan and upgrades pon to kakan without retaining kan tiles", async () => {
  const api = await loadApi();
  const hand = ["P", "P", "P", "1m", "2m", "3m", "4m", "5m", "6m", "7m", "8m", "9m", "E"];

  const minkanSnapshot = api.replayKyoku([
    startKyoku([hand, startKyoku().info.msg.tehais[1], startKyoku().info.msg.tehais[2], startKyoku().info.msg.tehais[3]]),
    msg("minkan", { actor: 0, pai: "P", consumed: ["P", "P", "P"] })
  ], 2, 0);
  assert.equal(minkanSnapshot.hand.filter(tile => tile === "ji5").length, 0);
  assert.equal(minkanSnapshot.melds[0].type, "minkan");
  assert.equal(minkanSnapshot.melds[0].consumed.length, 3);

  const kakanSnapshot = api.replayKyoku([
    startKyoku([hand, startKyoku().info.msg.tehais[1], startKyoku().info.msg.tehais[2], startKyoku().info.msg.tehais[3]]),
    msg("pon", { actor: 0, pai: "P", consumed: ["P", "P"] }),
    msg("kakan", { actor: 0, pai: "P", consumed: ["P"] })
  ], 3, 0);
  assert.equal(kakanSnapshot.hand.filter(tile => tile === "ji5").length, 0);
  assert.equal(kakanSnapshot.melds.length, 1);
  assert.equal(kakanSnapshot.melds[0].type, "kakan");
  assert.equal(kakanSnapshot.melds[0].consumed.length, 3);
});

test("extracts bad discards and calls at exactly 5 percent, filters actors and reached moves", async () => {
  const api = await loadApi();
  const zeroRows = () => [Array(34).fill(0)];
  const exactRows = zeroRows();
  exactRows[0][4] = 500;
  const aboveRows = zeroRows();
  aboveRows[0][4] = 501;
  const report = {
    reportId: "bad-report",
    naga_types: { "0": "ニシキ" },
    pred: [[
      startKyoku(),
      discardPrediction(1, "5m", ["5m"], exactRows),
      discardPrediction(2, "5m", ["5m"], exactRows),
      discardPrediction(0, "5m", ["5m"], exactRows, { reached: true }),
      discardPrediction(0, "5m", ["5m"], aboveRows),
      {
        info: { msg: { type: "dahai", actor: 1, pai: "5p" } },
        huro: { "0": [{ "0": 9500, "4": 500 }] }
      },
      msg("pon", { actor: 0, kind: 4, target: 1, pai: "5p", consumed: ["5p", "5p"] }),
      msg("tsumo", { actor: 2, pai: "1p" })
    ]]
  };
  const bad = api.extractBadMoves(report, 0, { thresholdPercent: 5 });
  assert.deepEqual(Array.from(bad.map(item => item.id)), ["bad-report|0|0|5|call"]);
  const seatOneBad = api.extractBadMoves(report, 1, { thresholdPercent: 5 });
  assert.deepEqual(Array.from(seatOneBad.map(item => item.id)), ["bad-report|1|0|1|discard"]);
  const seatTwoBad = api.extractBadMoves(report, 2, { thresholdPercent: 5 });
  assert.deepEqual(Array.from(seatTwoBad.map(item => item.id)), ["bad-report|2|0|2|discard"]);
});

test("supports custom extraction decision, model, threshold, and max-count filters", async () => {
  const api = await loadApi();
  const firstRows = [Array(34).fill(0), Array(34).fill(0)];
  firstRows[0][4] = 400;
  firstRows[1][4] = 600;
  const secondRows = [Array(34).fill(0), Array(34).fill(0)];
  secondRows[0][4] = 300;
  secondRows[1][4] = 400;
  const report = {
    reportId: "custom-report",
    naga_types: { "0": "M0", "1": "M1" },
    pred: [[
      startKyoku(),
      discardPrediction(0, "5m", ["4m", "4m"], firstRows),
      discardPrediction(0, "5m", ["4m", "4m"], secondRows, { reach: [7000, 0] })
    ]]
  };

  const anyModel = api.extractBadMoves(report, 0, { modelMode: "any" });
  assert.deepEqual(Array.from(anyModel.map(item => item.id)), [
    "custom-report|0|0|1|discard",
    "custom-report|0|0|2|discard"
  ]);
  assert.deepEqual(Array.from(anyModel[0].badMoveModels), ["M0"]);
  assert.deepEqual(Array.from(api.extractBadMoves(report, 0, { modelMode: "all" }).map(item => item.id)), [
    "custom-report|0|0|2|discard"
  ]);
  assert.deepEqual(Array.from(api.extractBadMoves(report, 0, { modelNames: ["M1"] }).map(item => item.id)), [
    "custom-report|0|0|2|discard"
  ]);
  assert.deepEqual(Array.from(api.extractBadMoves(report, 0, { modelNames: ["M0"] }).map(item => item.id)), [
    "custom-report|0|0|1|discard",
    "custom-report|0|0|2|discard"
  ]);
  assert.deepEqual(Array.from(api.extractBadMoves(report, 0, { modelNames: ["M0", "M1"], modelMode: "all" }).map(item => item.id)), [
    "custom-report|0|0|2|discard"
  ]);
  assert.deepEqual(Array.from(api.extractBadMoves(report, 0, { modelNames: ["未解析モデル"] }).map(item => item.id)), []);
  assert.deepEqual(Array.from(api.normalizeExtractionOptions({ modelNames: [" M0 ", "M1", "M0"] }).modelNames), ["M0", "M1"]);
  assert.deepEqual(Array.from(api.extractBadMoves(report, 0, { decisionType: "reach" }).map(item => item.id)), [
    "custom-report|0|0|2|discard"
  ]);
  assert.deepEqual(Array.from(api.extractBadMoves(report, 0, { decisionType: "discard" }).map(item => item.id)), [
    "custom-report|0|0|1|discard", "custom-report|0|0|2|discard"
  ]);
  assert.equal(api.extractBadMoves(report, 0, { maxCandidates: 1 }).length, 2);
  assert.equal(api.extractBadMoves(report, 0, { thresholdPercent: 4 }).length, 2);
  assert.throws(() => api.normalizeExtractionOptions({ thresholdPercent: 0 }), /between 0.1 and 50/);
  assert.throws(() => api.normalizeExtractionOptions({ thresholdPercent: 51 }), /between 0.1 and 50/);
  assert.throws(() => api.normalizeExtractionOptions({ maxCandidates: 0 }), /between 1 and 500/);
});

test("canonicalizes post-discard fallback URLs to the prediction-bearing pre-discard tv", async () => {
  const api = await loadApi();
  const rows = [Array(34).fill(0)];
  rows[0][0] = 500;
  const report = {
    reportId: "dedupe",
    naga_types: { "0": "ニシキ" },
    pred: [[
      startKyoku(),
      discardPrediction(0, "1m", ["1m"], rows),
      msg("dahai", { actor: 0, pai: "1m" })
    ]]
  };
  const bad = api.extractBadMoves(report, 0);
  assert.deepEqual(Array.from(bad.map(item => item.id)), [
    "dedupe|0|0|1|discard"
  ]);
  const one = api.sceneCandidate(report, { reportId: "dedupe", tw: 0, ts: 0, tv: 1 });
  const two = api.sceneCandidate(report, { reportId: "dedupe", tw: 0, ts: 0, tv: 2 });
  assert.equal(one.id, two.id);
  assert.equal(two.tv, 1);
  assert.equal(two.sourceTv, 1);
  assert.equal(new URL(two.nagaUrl).searchParams.get("tv"), "1");
});

test("all selected-model call and riichi disagreements survive threshold, genre, all-model and count filters", async () => {
  const api=await loadApi(), rows=[Array(34).fill(0),Array(34).fill(0)];
  rows[0][4]=rows[1][4]=9000;
  const low=rows.map(r=>r.map((v,i)=>i===4?100:v));
  const report={reportId:'forced-decisions',naga_types:{0:'M0',1:'M1'},pred:[[
    startKyoku(),discardPrediction(0,'5m',['4m','4m'],low),
    {info:{msg:{type:'dahai',actor:1,pai:'5p'}},huro:{0:[{0:6000,4:4000},{0:2000,4:8000}]}},
    msg('pon',{actor:0,kind:4,target:1,pai:'5p',consumed:['5p','5p']}),
    msg('tsumo',{actor:2,pai:'1p'}),
    discardPrediction(0,'5m',['5m','5m'],rows,{reach:[7000,1000]}),
    msg('dahai',{actor:0,pai:'5m'}),
    discardPrediction(0,'5m',['5m','5m'],rows,{reach:[3000,9000]}),
    msg('reach',{actor:0}),msg('dahai',{actor:0,pai:'5m'})
  ]]};
  const found=api.extractBadMoves(report,0,{maxCandidates:1,thresholdPercent:1,decisionType:'discard',modelMode:'all',modelNames:['M0','M1']});
  assert.deepEqual(Array.from(found.map(c=>c.tv)),[1,2,5,7]);
  for(const c of found.slice(1))assert.deepEqual(Array.from(c.decisionMismatchModels),['M0']);
  assert.deepEqual(Array.from(api.extractBadMoves(report,0,{modelNames:['M1'],thresholdPercent:1,maxCandidates:1}).map(c=>c.tv)),[1]);
  assert.equal(api.extractBadMoves(report,0,{modelNames:['unknown']}).length,0);
});

test("kan disagreement is detected above threshold and missing predictions are not treated as a model vote",async()=>{
  const api=await loadApi();
  const report={reportId:'forced-kan',naga_types:{0:'M0',1:'M1'},pred:[[
    startKyoku(),{info:{msg:{type:'tsumo',actor:0,pai:'5p'}},kan:[{0:4000,2:6000}]},
    msg('dahai',{actor:0,pai:'5p'}),msg('tsumo',{actor:1,pai:'1m'})
  ]]};
  const [c]=api.extractBadMoves(report,0,{decisionType:'reach',thresholdPercent:0.1,modelMode:'all',modelNames:['M0','M1']});
  assert.equal(c.actualCallAction,'pass');assert.deepEqual(Array.from(c.decisionMismatchModels),['M0']);
  assert.equal(api.extractBadMoves(report,0,{decisionType:'reach',thresholdPercent:0.1,modelNames:['M1']}).length,0);
});

test("a matching kan decision cannot hide a riichi disagreement at the same scene",async()=>{
  const api=await loadApi(),row=Array(34).fill(0);row[4]=9000;
  const draw=discardPrediction(0,'5m',['5m'],[row],{reach:[9000]});draw.kan=[{0:8000,1:2000}];
  const report={reportId:'kan-and-riichi',naga_types:{0:'M0'},pred:[[startKyoku(),draw,msg('dahai',{actor:0,pai:'5m'}),msg('tsumo',{actor:1,pai:'1m'})]]};
  const found=api.extractBadMoves(report,0,{decisionType:'call',thresholdPercent:0.1,maxCandidates:1});
  assert.equal(found.length,1);assert.equal(found[0].decisionType,'discard');assert.equal(found[0].hasRiichiJudgment,true);
  assert.deepEqual(Array.from(found[0].decisionMismatchModels),['M0']);assert.equal(found[0].tv,1);
});

test('matching discards extract only riichi disagreements in both directions at every detection level',async()=>{
  const api=await loadApi(),row=Array(34).fill(0);row[4]=10000;
  for(const detectionLevel of ['all','many','normal','few']){
    for(const [actualReach,rate,expected] of [[false,9000,1],[true,1000,1],[false,1000,0],[true,9000,0],[true,0,1],[false,5000,1],[true,5000,0],[true,null,0]]){
      const report={reportId:'riichi-only-match',naga_types:{0:'M0'},pred:[[
        startKyoku(),discardPrediction(0,'5m',['5m'],[row],{reach:[rate]}),
        ...(actualReach?[msg('reach',{actor:0})]:[]),msg('dahai',{actor:0,pai:'5m'})
      ]]};
      const found=api.extractBadMoves(report,0,{detectionLevel,modelNames:['M0']});
      assert.equal(found.length,expected,`${detectionLevel}: actual=${actualReach}, rate=${rate}`);
      if(expected){assert.equal(found[0].actualReach,actualReach);assert.equal(found[0].actualDiscard,found[0].models[0].recommendation);assert.deepEqual(Array.from(found[0].decisionMismatchModels),['M0']);}
    }
  }
});

// Synthetic reports exercise the NAGA huro kind comparison, not a user's game.
function callPatternReport(rows, kind = 2) {
  return {reportId:'call-pattern-regression',naga_types:{0:'M0',1:'M1'},pred:[[
    startKyoku(),
    {...msg('dahai',{actor:3,pai:'3m'}),huro:{0:rows}},
    kind === 0 ? msg('tsumo',{actor:0,pai:'P'}) : msg(kind === 4 ? 'pon' : 'chi',{
      actor:0,target:3,kind,pai:'3m',consumed:kind === 1 ? ['4m','5m'] : kind === 2 ? ['2m','4m'] : kind === 3 ? ['1m','2m'] : ['3m','3m']
    })
  ]]};
}

test('different chi shapes are extracted at every level even though both decisions are to call',async()=>{
  const api=await loadApi(),report=callPatternReport([{0:0,1:9900,2:100},{0:0,1:100,2:9900}]);
  for(const detectionLevel of ['all','many','normal','few']){
    const found=api.extractBadMoves(report,0,{detectionLevel,modelNames:['M0'],decisionType:'discard',modelMode:'all',maxCandidates:1});
    assert.equal(found.length,1);
    const candidate=found[0];
    assert.equal(candidate.actualCallAction,'call');assert.equal(candidate.callRecommendedActions[0],'call');
    assert.equal(candidate.actualCallCode,2);assert.deepEqual(Array.from(candidate.callRecommendedCodes),[1,2]);
    assert.deepEqual(Array.from(candidate.decisionMismatchModels),['M0']);
    assert.deepEqual(Array.from(candidate.callPatternMismatchModels),['M0']);
    assert.equal(api.extractBadMoves(report,0,{detectionLevel,modelNames:['M1']}).length,0);
  }
});

test('raw call recommendations follow NAGA tie order and do not sum separate chi choices',async()=>{
  const api=await loadApi();
  for(const [rows,kind,expected] of [
    [[{0:0,1:5000,2:5000}],1,1],
    [[{0:0,1:5000,2:5000}],2,0],
    [[{0:4000,1:3000,2:3000}],0,0],
    [[{0:4000,1:3000,2:3000}],1,1],
    [[{0:0,1:9900,4:100}],4,1],
    [[{0:0,1:100,4:9900}],1,1],
    [[{0:0,1:0,2:0}],2,0],
    [[{0:0,1:9900,2:100},null],2,1]
  ]){
    const report=callPatternReport(rows,kind);
    assert.equal(api.extractBadMoves(report,0,{detectionLevel:'few',modelNames:['M0']}).length,expected,JSON.stringify({rows,kind}));
    assert.equal(api.extractBadMoves(report,0,{detectionLevel:'all',modelNames:['M1']}).length,0);
  }
});
