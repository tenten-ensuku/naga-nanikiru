// V382: NAGA viewer 1.3 loss evaluation.
// New questions carry adjustedProbabilities (loss-corrected recommendation)
// and lossEvaluation.tiles[tile][model] = {lossPt, conf, bad}. Older questions
// and models without loss data keep the raw bars and the 5% bad-move rule.
// V387: the classic (raw) bar and the 5% rule are the default again; the
// loss-corrected bar is an opt-in view and the loss panel is information only.
// V403: the loss basis is the default again (bars, scoring and extraction);
// the classic bar stays one tap away. A new storage key resets old choices.
(function (root) {
  "use strict";
  const STORAGE_KEY = "minkiru:naga-bar-mode-v403";
  const RAW_BAD_PERCENT = 5;
  let memoryMode = null;

  const esc = value => String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" })[char]);
  const hasAdjusted = question => Boolean(question && question.adjustedProbabilities && typeof question.adjustedProbabilities === "object" && Object.keys(question.adjustedProbabilities).length);
  const hasLoss = question => Boolean(question && question.lossEvaluation && question.lossEvaluation.tiles && typeof question.lossEvaluation.tiles === "object");

  function mode() {
    if (memoryMode) return memoryMode;
    try { memoryMode = root.localStorage?.getItem(STORAGE_KEY) === "raw" ? "raw" : "adj"; } catch { memoryMode = "adj"; }
    return memoryMode;
  }

  function setMode(next) {
    memoryMode = next === "raw" ? "raw" : "adj";
    try { root.localStorage?.setItem(STORAGE_KEY, memoryMode); } catch { /* storage unavailable */ }
    return memoryMode;
  }

  // Bars: loss-corrected by default, classic when the student switches.
  function barProbabilities(question, requested = mode()) {
    if (requested !== "raw" && hasAdjusted(question)) return question.adjustedProbabilities;
    return question?.probabilities || {};
  }

  // V410: riichi true/false picks that variant when the question kept both
  // (riichi decisions generated from V410 on); otherwise the tile's best variant.
  function tileLoss(question, tile, modelIndex, riichi = null) {
    if (!hasLoss(question)) return null;
    const entry = question.lossEvaluation.tiles[tile]?.[modelIndex];
    const variant = riichi == null ? null : entry?.variants?.[riichi ? "riichi" : "dama"];
    const pick = variant || entry;
    return pick && Number.isFinite(Number(pick.lossPt)) ? pick : null;
  }
  const hasVariants = (question, tile) => (question?.lossEvaluation?.tiles?.[tile] || []).some(entry => entry?.variants);

  // Per model: loss rule when this model has loss data, otherwise <= 5%.
  function badFlags(question, tile, modelCount = (question?.models || []).length, riichi = null) {
    return Array.from({ length: modelCount }, (_unused, index) => {
      const loss = hasLoss(question) && question.lossEvaluation.models?.[index] ? tileLoss(question, tile, index, riichi) : null;
      if (loss) return Boolean(loss.bad);
      return Number(question?.probabilities?.[tile]?.[index] ?? 0) <= RAW_BAD_PERCENT;
    });
  }

  function usesLossRule(question) {
    return hasLoss(question) && (question.lossEvaluation.models || []).some(Boolean);
  }

  function lossText(entry) {
    return entry ? `${Number(entry.lossPt).toFixed(2)}pt` : "—";
  }

  function markup(question, { selected = null, actual = null, indices = null, tileLabel = String, riichi = null, actualRiichi = null } = {}) {
    if (question?.decisionType === "call" || !hasAdjusted(question)) return "";
    const current = mode();
    const toggle = `<div class="naga-loss-toggle-v382" role="group" aria-label="推奨度バーの種類">${[["adj", "損失補正"], ["raw", "従来"]].map(([value, label]) => `<button type="button" data-naga-bar-mode-v382="${value}" aria-pressed="${current === value}">${label}</button>`).join("")}</div>`;
    const models = question.models || [];
    const order = (Array.isArray(indices) && indices.length ? indices : models.map((_model, index) => index))
      .filter(index => models[index] && tileLoss(question, selected, index, riichi));
    const pastDiffers = actual && (actual !== selected || (riichi != null && actualRiichi != null && Boolean(riichi) !== Boolean(actualRiichi) && hasVariants(question, actual)));
    const rows = order.map(index => {
      const mine = tileLoss(question, selected, index, riichi);
      const past = pastDiffers ? tileLoss(question, actual, index, actualRiichi) : null;
      const badge = mine?.bad ? `<span class="naga-loss-bad-v382">損失悪手</span>` : "";
      return `<li><span class="naga-loss-model-v382">${esc(models[index].name)}</span><span class="naga-loss-value-v382"><b>${lossText(mine)}</b>${badge}</span>${past ? `<span class="naga-loss-past-v382">当時 ${lossText(past)}${past.bad ? "（損失悪手）" : ""}</span>` : ""}</li>`;
    }).join("");
    const lossBlock = rows
      ? `<p class="naga-loss-title-v382">予測損失（${esc(tileLabel(selected))}を${riichi != null && hasVariants(question, selected) ? (riichi ? "リーチで" : "ダマで") : ""}切った場合）</p><ul class="naga-loss-list-v382">${rows}</ul><p class="naga-loss-note-v382">第一候補と比べた損の見積もり。損失が基準以上かつ悪手確信度95%以上で「損失悪手」です（正誤もこの基準で判定。損失評価のないモデルは推奨率5％以下）。</p>`
      : "";
    return `<section class="naga-loss-v382" aria-label="NAGAの損失評価"><div class="naga-loss-head-v382"><span>推奨度バー</span>${toggle}</div>${lossBlock}</section>`;
  }

  root.MinkiruNagaLossV382 = { mode, setMode, barProbabilities, badFlags, usesLossRule, tileLoss, markup, hasAdjusted, hasLoss };
})(globalThis);
