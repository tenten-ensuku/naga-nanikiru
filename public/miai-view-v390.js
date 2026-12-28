// V390: Miai C is shown the way Miai's own viewer shows a decision, not as a
// bar: Miai's pick with E[V] beside the compared choice (match or ▲ pt loss),
// then the ranked actions with probability and loss. Data comes from
// question.miai, written by the generator from Miai's analysis.
(function (root) {
  "use strict";
  const MODEL_NAME = "Miai C";
  const esc = value => String(value ?? "").replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
  const has = question => Boolean(question && question.miai && Array.isArray(question.miai.actions) && question.miai.actions.length);
  // V407: Miai A / B / C (the creator picks the style when analysing).
  const isMiai = model => /^Miai [ABC]$/.test(String(model && model.name || model || ""));
  const miaiIndex = question => (question?.models || []).findIndex(isMiai);
  // Indices of the models drawn as bars: every model except Miai.
  const barIndices = (question, indices) => (indices || (question?.models || []).map((_, i) => i)).filter(i => !isMiai(question?.models?.[i]));
  const barModels = question => (question?.models || []).map((model, index) => ({ ...model, index })).filter(model => !isMiai(model));

  const toApp = pai => root.NagaGeneratorV44?.tileToAppCode?.(pai) || null;
  const plain = tile => ({ aka1: "man5", aka2: "pin5", aka3: "sou5" })[tile] || tile;
  const number = pai => Number(String(pai || "").charAt(0));
  function callCode(action) {
    if (action.type === "none") return 0;
    if (action.type === "pon") return 4;
    if (action.type === "daiminkan") return 5;
    if (action.type !== "chi") return null;
    const called = number(action.pai), others = (action.consumed || []).map(number);
    return others.every(n => called < n) ? 1 : others.every(n => called > n) ? 3 : 2;
  }
  function tilesOf(action) {
    if (action.type === "ankan") return (action.consumed || []).map(toApp);
    if (["chi", "pon", "daiminkan"].includes(action.type)) return [...(action.consumed || []), action.pai].map(toApp);
    return action.pai ? [toApp(action.pai)] : [];
  }
  function verbOf(action, question) {
    switch (action.type) {
      case "dahai": return "打";
      case "reach_dahai": return "リーチ 打";
      case "chi": return "チー";
      case "pon": return "ポン";
      case "daiminkan": return "カン";
      case "ankan": return "暗槓";
      case "kakan": return "加槓";
      case "hora": return question?.decisionType === "call" ? "ロン" : "ツモ";
      case "ryukyoku": return "九種九牌";
      case "none": return question?.decisionType === "call" ? "スルー" : "見送り";
      default: return action.type;
    }
  }

  // Does a Miai action match a choice? choice = {tile, riichi} or {call}.
  function matches(action, choice) {
    if (!choice) return false;
    if (choice.call != null) {
      const call = String(choice.call);
      if (call === "pass") return action.type === "none";
      if (call === "kan") return ["daiminkan", "ankan", "kakan"].includes(action.type);
      if (call === "call") return ["chi", "pon"].includes(action.type);
      const code = /^call:([1-5])$/.exec(call);
      return Boolean(code) && callCode(action) === Number(code[1]);
    }
    if (!choice.tile || !["dahai", "reach_dahai"].includes(action.type)) return false;
    if ((action.type === "reach_dahai") !== Boolean(choice.riichi)) return false;
    return toApp(action.pai) === choice.tile;
  }
  function find(question, choice) {
    const actions = question.miai.actions;
    const exact = actions.find(action => matches(action, choice));
    if (exact || !choice?.tile) return exact || null;
    // A red five and a plain five are one choice when Miai lists only one of them.
    return actions.find(action => ["dahai", "reach_dahai"].includes(action.type) && (action.type === "reach_dahai") === Boolean(choice.riichi) && plain(toApp(action.pai)) === plain(choice.tile)) || null;
  }
  const best = question => question.miai.actions[0];
  // Miai's recommendation in the shared vocabulary: discard tile + riichi, or call action.
  function recommendation(question) {
    if (!has(question)) return null;
    const action = best(question);
    if (["dahai", "reach_dahai"].includes(action.type)) return { tile: toApp(action.pai), riichi: action.type === "reach_dahai" };
    if (action.type === "none") return { call: "pass" };
    if (["daiminkan", "ankan", "kakan"].includes(action.type)) return { call: "kan", code: callCode(action) };
    if (["chi", "pon"].includes(action.type)) return { call: "call:" + callCode(action) };
    return { other: action.type };
  }

  const pt = value => value == null || !Number.isFinite(Number(value)) ? "" : (Number(value) < 0 ? "−" : "") + Math.abs(Number(value)).toFixed(1) + "pt";
  // V411: a zero loss is shown as 0, not left blank.
  const loss = action => action.loss == null ? "" : action.loss < 0.05 ? "0.0pt" : "▲" + Number(action.loss).toFixed(1) + "pt";
  function actionMarkup(action, question, tileImage) {
    const tiles = tilesOf(action).filter(Boolean).map(tile => `<span class="miai-tile-v390">${tileImage(tile)}</span>`).join("");
    return `<span class="miai-act-v390">${tiles ? `<span class="miai-tiles-v390">${tiles}</span>` : ""}<strong>${esc(verbOf(action, question))}</strong></span>`;
  }
  function side(className, head, value, action, question, tileImage) {
    const fill = action ? Math.max(0, Math.min(100, Number(action.prob) || 0)) : 0;
    return `<div class="miai-side-v390 ${className}" style="--miai-fill:${fill}%"><span class="miai-side-head-v390"><small>${esc(head)}</small><span>${esc(value)}</span></span>${action ? actionMarkup(action, question, tileImage) : '<span class="miai-act-v390">確率0.1%未満</span>'}</div>`;
  }

  // choice: the student's answer; actual: what the player did then.
  function markup(question, { choice = null, actual = null, tileImage = tile => esc(tile) } = {}) {
    if (!has(question)) return "";
    const top = best(question), mine = find(question, choice), then = find(question, actual);
    const same = mine && mine === top;
    const ev = question.miai.ev == null ? "" : `E[V] = ${pt(question.miai.ev)}`;
    const compare = choice
      ? side(same ? "is-match" : "is-differ", same ? "あなた：一致" : "あなた：不一致", same ? "" : mine ? loss(mine) || "±0.0pt" : "", mine, question, tileImage)
      : "";
    const rows = question.miai.actions.map(action => {
      const tags = [action === mine ? "あなた" : "", action === then ? "当時" : ""].filter(Boolean).map(tag => `<em>${tag}</em>`).join("");
      return `<li class="${action === top ? "is-top" : ""}" style="--miai-fill:${Math.max(0, Math.min(100, Number(action.prob) || 0))}%">${actionMarkup(action, question, tileImage)}<span class="miai-tags-v390">${tags}</span><span class="miai-prob-v390">${Number(action.prob).toFixed(1)}%</span><span class="miai-loss-v390">${esc(loss(action))}</span></li>`;
    }).join("");
    return `<section class="miai-view-v390" aria-label="${question?.miai?.model || MODEL_NAME}の推奨"><div class="miai-card-v390">${side("is-pick", question?.miai?.model || MODEL_NAME, ev, top, question, tileImage)}${compare ? `<span class="miai-sep-v390" aria-hidden="true">${same ? "=" : "≠"}</span>${compare}` : ""}</div><ol class="miai-list-v390">${rows}</ol><p class="miai-note-v390">数字は選ぶ確率、▲は最善手との期待値の差（pt）。解析AI：Miai Mahjong by nanomena</p></section>`;
  }

  // V392: like Miai's hand view, each discard's probability fills its tile from
  // the bottom in yellow-green; the top choice also gets a percent label.
  function discardShares(question) {
    const shares = {};
    if (!has(question)) return shares;
    for (const action of question.miai.actions) {
      if (!["dahai", "reach_dahai"].includes(action.type)) continue;
      const tile = toApp(action.pai);
      if (tile) shares[tile] = (shares[tile] || 0) + (Number(action.prob) || 0);
    }
    return shares;
  }
  function tileGauge(question, tile) {
    const shares = discardShares(question), value = shares[tile];
    if (!value) return "";
    // V402: no % label on the tile; the Miai card below lists the numbers.
    const percent = Math.max(0, Math.min(100, value));
    return `<span class="miai-gauge-wrap-v392" aria-hidden="true"><span class="miai-gauge-v392" style="--miai-gauge:${percent.toFixed(1)}%"></span></span>`;
  }

  // V394: the same card for a NAGA model, so the detail always explains the
  // model used as the grading basis: its pick, the compared discard and its
  // ranked discards with recommendation % and NAGA's loss estimate when saved.
  function modelMarkup(question, modelIndex, { choice = null, actual = null, tileImage = tile => esc(tile), actualLabel = "当時" } = {}) {
    const model = question?.models?.[modelIndex];
    if (!model || question.decisionType === "call" || isMiai(model) || !model.recommendation) return "";
    const probs = question.probabilities || {};
    const percent = tile => Number(probs[tile]?.[modelIndex]);
    const lossOf = (tile, riichi = null) => {
      const entry = root.MinkiruNagaLossV382?.tileLoss?.(question, tile, modelIndex, riichi);
      return entry ? Number(entry.lossPt) : null;
    };
    // V394: discards NAGA rated with a loss are listed even at 0%, by recommendation then loss.
    const value = tile => Number.isFinite(percent(tile)) ? percent(tile) : 0;
    const tiles = [...new Set([...Object.keys(probs), ...Object.keys(question.lossEvaluation?.tiles || {})])]
      .filter(tile => value(tile) >= 0.1 || lossOf(tile) != null || tile === choice?.tile || tile === actual?.tile || tile === model.recommendation)
      .sort((a, b) => value(b) - value(a) || (lossOf(a) ?? 1e9) - (lossOf(b) ?? 1e9));
    const shown = tiles.slice(0, 10);
    for (const tile of [choice?.tile, actual?.tile]) if (tile && tiles.includes(tile) && !shown.includes(tile)) shown.push(tile);
    const rowOf = tile => ({ tile, prob: Number.isFinite(percent(tile)) ? percent(tile) : 0, loss: lossOf(tile) });
    const pickTile = model.recommendation;
    const riichi = model.riichi === true;
    const act = (tile, verb) => `<span class="miai-act-v390"><span class="miai-tiles-v390"><span class="miai-tile-v390">${tileImage(tile)}</span></span><strong>${esc(verb)}</strong></span>`;
    const lossText = value => value == null ? "" : value <= 0 ? "0.00pt" : "▲" + value.toFixed(2) + "pt";
    const fill = value => Math.max(0, Math.min(100, Number(value) || 0));
    const pick = rowOf(pickTile);
    const sideOf = (cls, head, value, row, verb) => `<div class="miai-side-v390 ${cls}" style="--miai-fill:${fill(row.prob)}%"><span class="miai-side-head-v390"><small>${esc(head)}</small><span>${esc(value)}</span></span>${act(row.tile, verb)}</div>`;
    let compare = "";
    if (choice?.tile) {
      const same = choice.tile === pickTile && (choice.riichi === undefined || Boolean(choice.riichi) === riichi);
      const mine = { ...rowOf(choice.tile), loss: lossOf(choice.tile, choice.riichi === undefined ? null : Boolean(choice.riichi)) };
      const value = same ? "" : lossText(mine.loss) || `推奨度 ${mine.prob.toFixed(1)}%`;
      compare = `<span class="miai-sep-v390" aria-hidden="true">${same ? "=" : "≠"}</span>${sideOf(same ? "is-match" : "is-differ", same ? "あなた：一致" : "あなた：不一致", value, mine, choice.riichi ? "リーチ 打" : "打")}`;
    }
    // V410: a riichi choice gets its own row with the riichi loss, when the question kept both variants.
    function riichiRow() {
      const variants = (question.lossEvaluation?.tiles?.[choice?.tile] || [])[modelIndex]?.variants;
      if (!choice?.riichi || !variants?.riichi) return "";
      const loss = Number(variants.riichi.lossPt);
      return `<li class="is-riichi-v410">${act(choice.tile, "リーチ 打")}<span class="miai-tags-v390"><em>あなた</em></span><span class="miai-prob-v390"></span><span class="miai-loss-v390">${esc(lossText(loss))}</span></li>`;
    }
    const rows = shown.map(tile => {
      const row = rowOf(tile);
      const tags = [tile === choice?.tile ? "あなた" : "", tile === actual?.tile ? actualLabel : ""].filter(Boolean).map(tag => `<em>${tag}</em>`).join("");
      return `<li class="${tile === pickTile ? "is-top" : ""}" style="--miai-fill:${fill(row.prob)}%">${act(tile, "打")}<span class="miai-tags-v390">${tags}</span><span class="miai-prob-v390">${row.prob.toFixed(1)}%</span><span class="miai-loss-v390">${esc(lossText(row.loss))}</span></li>`;
    }).join("") + riichiRow();
    const hasLossData = shown.some(tile => lossOf(tile) != null);
    const note = `数字は${esc(model.name)}の推奨度${hasLossData ? "、▲はNAGAが見積もった第一候補との損失（pt）" : ""}。${riichi ? "このモデルはリーチを推奨しています。" : ""}`;
    return `<section class="miai-view-v390 model-view-v394" aria-label="${esc(model.name)}の推奨"><div class="miai-card-v390">${sideOf("is-pick", model.name, "第一推奨", pick, riichi ? "リーチ 打" : "打")}${compare}</div><ol class="miai-list-v390">${rows}</ol><p class="miai-note-v390">${note}</p></section>`;
  }
  // The detail card for the grading-basis model: Miai's own card, or the NAGA model card.
  function basisMarkup(question, modelIndex, options = {}) {
    return isMiai(question?.models?.[modelIndex]) ? markup(question, options) : modelMarkup(question, modelIndex, options);
  }

  // V406: Miai's own viewer opens a log passed as ?url= (a tenhou URL or JSON).
  // Only this kyoku is sent, with seat labels instead of player names; the
  // learner then picks the "★あなた" seat and Miai C and presses 検討する there.
  function reviewUrl(question) {
    const log = question?.miai?.log;
    if (!log || typeof log.kyoku !== "string" || !Number.isInteger(log.seat)) return "";
    let kyoku;
    try { kyoku = JSON.parse(log.kyoku); } catch { return ""; }
    const relative = ["★あなた", "下家", "対面", "上家"];
    const name = Array.from({ length: 4 }, (_unused, seat) => relative[(seat - log.seat + 4) % 4]);
    // V412: NAGA's custom_haihu entry is already a one-kyoku log ([[round, scores, ...]]);
    // wrapping it again made Miai reject it as an unreadable record.
    const entries = Array.isArray(kyoku?.[0]?.[0]) ? kyoku : [kyoku];
    const game = { title: ["みん切る", ""], name, rule: { disp: log.hanchan === false ? "般東喰赤" : "般南喰赤", aka: 1 }, log: entries };
    return `https://riichi.miai.moe/?url=${encodeURIComponent(JSON.stringify(game))}`;
  }

  root.MinkiruMiaiViewV390 = Object.freeze({ reviewUrl, modelMarkup, basisMarkup, MODEL_NAME, has, isMiai, miaiIndex, barIndices, barModels, recommendation, matches, find, callCode, tilesOf, verbOf, markup, discardShares, tileGauge });
})(typeof globalThis !== "undefined" ? globalThis : this);
