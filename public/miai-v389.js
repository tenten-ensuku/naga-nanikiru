// V389: Miai Mahjong (https://riichi.miai.moe/) as an optional extra model.
// Miai C reads one seat's MJAI events in the creator's browser. NAGA reports
// already carry MJAI events in pred[kyoku][i].info.msg, so the seat's view is
// rebuilt from them (other players' hands and draws hidden as "?"), analysed,
// and written back into the report as one more model. Everything downstream
// (bars, scoring, extraction, JSON boards) then treats Miai like a NAGA type.
(function (root) {
  "use strict";
  const MODEL_NAME = "Miai C";
  const BOT = "C";
  const MJAI_KEYS = ["type", "actor", "target", "pai", "consumed", "tsumogiri", "bakaze", "kyoku", "honba", "kyotaku", "oya", "scores", "tehais", "dora_marker", "deltas", "reason"];
  const TILE_COLUMNS = (() => {
    const columns = {};
    ["m", "p", "s"].forEach((suit, suitIndex) => {
      for (let n = 1; n <= 9; n += 1) columns[`${n}${suit}`] = suitIndex * 9 + n - 1;
      columns[`5${suit}r`] = 34 + suitIndex;
    });
    ["E", "S", "W", "N", "P", "F", "C"].forEach((honor, index) => { columns[honor] = 27 + index; });
    return columns;
  })();

  const isObject = value => value && typeof value === "object" && !Array.isArray(value);
  const message = entry => (isObject(entry?.info?.msg) ? entry.info.msg : null);
  const modelNames = report => Object.keys(report?.naga_types || {}).filter(key => /^\d+$/.test(key)).sort((a, b) => a - b).map(key => String(report.naga_types[key]));

  function clean(msg) {
    const event = {};
    MJAI_KEYS.forEach(key => { if (msg[key] !== undefined) event[key] = msg[key]; });
    return event;
  }

  function seatView(event, seat) {
    if (event.type === "start_kyoku" && Array.isArray(event.tehais)) {
      return { ...event, tehais: event.tehais.map((hand, index) => (index === seat ? hand.slice() : hand.map(() => "?"))) };
    }
    if (event.type === "tsumo" && event.actor !== seat) return { ...event, pai: "?" };
    return event;
  }

  // The seat's event stream plus, for each event index, the report entry it came from.
  function seatEvents(report, seat) {
    const events = [{ type: "start_game" }];
    const sources = [null];
    (Array.isArray(report?.pred) ? report.pred : []).forEach((kyoku, k) => {
      (Array.isArray(kyoku) ? kyoku : []).forEach((entry, i) => {
        const msg = message(entry);
        if (!msg || typeof msg.type !== "string") return;
        if (msg.type === "start_kyoku" && events.length > 1) { events.push({ type: "end_kyoku" }); sources.push(null); }
        events.push(seatView(clean(msg), seat));
        sources.push({ k, i });
      });
    });
    events.push({ type: "end_kyoku" }); sources.push(null);
    return { events, sources };
  }

  const isDecision = (entry, seat) => {
    const msg = message(entry);
    return Boolean(entry && (entry.dahai_pred || entry.dahai_detail) && msg && msg.actor === seat && ["tsumo", "chi", "pon"].includes(msg.type));
  };

  // [dama, riichi] x 37 columns in basis points, like NAGA's dahai_detail.
  function detailFrom(result) {
    const detail = [Array(37).fill(0), Array(37).fill(0)];
    let best = null;
    for (const candidate of result?.top_k || []) {
      const event = candidate.mjai;
      if (!event || (event.type !== "dahai" && event.type !== "reach_dahai")) continue;
      const column = TILE_COLUMNS[event.pai];
      if (column == null) continue;
      detail[event.type === "reach_dahai" ? 1 : 0][column] += Number(candidate.prob) || 0;
      if (!best) best = event.pai;
    }
    return { detail: detail.map(row => row.map(value => Math.round(value * 10000))), best };
  }

  // Adds Miai as model index N (after the NAGA types) for the analysed seat.
  function augmentReport(report, seat, results, sources) {
    const copy = structuredClone(report);
    const index = modelNames(copy).length;
    copy.naga_types = { ...(copy.naga_types || {}), [index]: MODEL_NAME };
    let decisions = 0;
    results.forEach((result, position) => {
      const source = sources[position];
      if (!source || !result?.acted) return;
      const entry = copy.pred?.[source.k]?.[source.i];
      if (!isDecision(entry, seat)) return;
      const { detail, best } = detailFrom(result);
      if (!best) return;
      if (!entry.dahai_detail || typeof entry.dahai_detail !== "object") entry.dahai_detail = {};
      entry.dahai_detail[index] = detail;
      if (Array.isArray(entry.dahai_pred)) {
        while (entry.dahai_pred.length < index) entry.dahai_pred.push(null);
        entry.dahai_pred[index] = null;
      }
      const msg = message(entry);
      if (Array.isArray(msg.pred_dahai)) {
        while (msg.pred_dahai.length < index) msg.pred_dahai.push(null);
        msg.pred_dahai[index] = best;
      }
      decisions += 1;
    });
    copy.miai = { model: MODEL_NAME, seat, decisions, index };
    return copy;
  }

  // Hands are independent, so each kyoku runs separately; this keeps the
  // single-kyoku scene fast and lets whole games use several CPU workers.
  function kyokuChunks(events, sources, kyoku = null) {
    const chunks = [];
    let current = null;
    events.forEach((event, index) => {
      if (event.type === "start_kyoku") {
        current = sources[index] && (kyoku == null || sources[index].k === kyoku) ? [index] : null;
        if (current) chunks.push(current);
      } else if (current && index > 0) {
        current.push(index);
        if (event.type === "end_kyoku") current = null;
      }
    });
    return chunks;
  }

  const ASSET_BASE = "/miai/2613/";
  const MODEL_URL = "/miai/model/riichi-4p-2613.safetensors";
  const MODEL_SHA256 = "18fcb4e40aab77cb4d652614c27719f87ad446c97b5a6a218fa3cb1c30ef6a69";
  function workerCount(single) {
    if (single) return 1;
    const cores = Number(root.navigator?.hardwareConcurrency) || 4;
    const memory = Number(root.navigator?.deviceMemory) || 8;
    return Math.max(1, Math.min(6, cores - 2, memory <= 4 ? 2 : 6));
  }

  // Browser only. onProgress({stage:"download"|"analyze", done, total}).
  async function analyze(report, seat, { kyoku = null, onProgress = null } = {}) {
    if (!Number.isInteger(seat) || seat < 0 || seat > 3) throw new Error("MiAi解析の対象プレイヤーを選んでください。");
    const sdk = await import(`${ASSET_BASE}index.js`);
    const modelBytes = await sdk.loadModelBytesWithCache({
      url: MODEL_URL, cacheKey: "riichi-4p-2613", expectedSha256: MODEL_SHA256,
      onProgress: (done, total) => onProgress?.({ stage: "download", done, total })
    });
    const { events, sources } = seatEvents(report, seat);
    const chunks = kyokuChunks(events, sources, Number.isInteger(kyoku) ? kyoku : null);
    if (!chunks.length) throw new Error("MiAiで解析できる局が見つかりませんでした。");
    const count = Math.min(workerCount(Number.isInteger(kyoku)), chunks.length);
    const wasmUrl = new URL(`${ASSET_BASE}mikiri.mjs`, root.location.href).href;
    const wgslUrl = new URL(`${ASSET_BASE}mikiri_v1.wgsl`, root.location.href).href;
    const clients = [];
    try {
      for (let i = 0; i < count; i += 1) {
        clients.push(await sdk.Riichi4P.create({
          modelBytes: modelBytes.slice(), wasmUrl, wgslUrl, seat, bot: BOT, topK: 64,
          backend: count === 1 ? "auto" : "wasm",
          eastOnly: report?.report_info?.hanchan === false
        }));
      }
      const results = Array(events.length).fill(null);
      let next = 0, done = 0;
      onProgress?.({ stage: "analyze", done, total: chunks.length });
      await Promise.all(clients.map(async client => {
        while (next < chunks.length) {
          const chunk = chunks[next++];
          const output = await client.analyzeLog([{ type: "start_game" }, ...chunk.map(index => events[index])]);
          chunk.forEach((index, offset) => { results[index] = output[offset + 1]; });
          done += 1;
          onProgress?.({ stage: "analyze", done, total: chunks.length });
        }
      }));
      const augmented = augmentReport(report, seat, results, sources);
      augmented.miai.kyoku = Number.isInteger(kyoku) ? kyoku : null;
      return augmented;
    } finally {
      await Promise.allSettled(clients.map(client => client.close()));
    }
  }

  root.MinkiruMiaiV389 = Object.freeze({ MODEL_NAME, BOT, MODEL_URL, MODEL_SHA256, seatEvents, kyokuChunks, augmentReport, detailFrom, modelNames, workerCount, analyze });
})(globalThis);
