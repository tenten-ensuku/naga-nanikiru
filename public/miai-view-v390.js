// V390: Miai C is shown the way Miai's own viewer shows a decision, not as a
// bar: Miai's pick with E[V] beside the compared choice (match or ▲ pt loss),
// then the ranked actions with probability and loss. Data comes from
// question.miai, written by the generator from Miai's analysis.
(function (root) {
  "use strict";
  const MODEL_NAME = "Miai C";
  const esc = value => String(value ?? "").replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
  const has = question => Boolean(question && question.miai && Array.isArray(question.miai.actions) && question.miai.actions.length);
  const isMiai = model => String(model && model.name || model || "") === MODEL_NAME;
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
  const loss = action => action.loss == null ? "" : action.loss < 0.05 ? "" : "▲" + Number(action.loss).toFixed(1) + "pt";
  function actionMarkup(action, question, tileImage) {
    const tiles = tilesOf(action).filter(Boolean).map(tile => `<span class="miai-tile-v390">${tileImage(tile)}</span>`).join("");
    return `<span class="miai-act-v390">${tiles ? `<span class="miai-tiles-v390">${tiles}</span>` : ""}<strong>${esc(verbOf(action, question))}</strong></span>`;
  }
  function side(className, head, value, action, question, tileImage) {
    const fill = action ? Math.max(0, Math.min(100, Number(action.prob) || 0)) : 0;
    return `<div class="miai-side-v390 ${className}" style="--miai-fill:${fill}%"><span class="miai-side-head-v390"><small>${esc(head)}</small><span>${esc(value)}</span></span>${action ? actionMarkup(action, question, tileImage) : '<span class="miai-act-v390">候補外</span>'}</div>`;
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
    return `<section class="miai-view-v390" aria-label="Miai Cの推奨"><div class="miai-card-v390">${side("is-pick", MODEL_NAME, ev, top, question, tileImage)}${compare ? `<span class="miai-sep-v390" aria-hidden="true">${same ? "=" : "≠"}</span>${compare}` : ""}</div><ol class="miai-list-v390">${rows}</ol><p class="miai-note-v390">数字は選ぶ確率、▲は最善手との期待値の差（pt）。解析AI：Miai Mahjong by nanomena</p></section>`;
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
    const top = Object.keys(shares).reduce((a, b) => shares[b] > shares[a] ? b : a);
    const percent = Math.max(0, Math.min(100, value));
    const label = tile === top ? `<span class="miai-gauge-label-v392">${Math.round(percent)}%</span>` : "";
    return `<span class="miai-gauge-wrap-v392" aria-hidden="true"><span class="miai-gauge-v392" style="--miai-gauge:${percent.toFixed(1)}%"></span>${label}</span>`;
  }

  root.MinkiruMiaiViewV390 = Object.freeze({ MODEL_NAME, has, isMiai, miaiIndex, barIndices, barModels, recommendation, matches, find, callCode, tilesOf, verbOf, markup, discardShares, tileGauge });
})(typeof globalThis !== "undefined" ? globalThis : this);
