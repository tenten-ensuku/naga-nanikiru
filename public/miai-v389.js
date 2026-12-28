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
  // V407: the creator picks the style. Same weights, another reward (rank-gap
  // weights from mikiri.json); a reward unit is 12500 x (sum of weights) / 15000 pt.
  const BOTS = Object.freeze({
    A: Object.freeze({ bot: "A", name: "Miai A", weights: [9, 3, 3, 1] }),
    B: Object.freeze({ bot: "B", name: "Miai B", weights: [6, 6, 6, 1] }),
    C: Object.freeze({ bot: "C", name: "Miai C", weights: [3, 3, 9, 1] })
  });
  const botOf = bot => BOTS[bot] || BOTS[BOT];
  const ptPerUnit = bot => 12500 * botOf(bot).weights.reduce((sum, value) => sum + value, 0) / (1.5 * 10000);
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

  const isOwnTurn = (msg, seat) => Boolean(msg && msg.actor === seat && ["tsumo", "chi", "pon"].includes(msg.type));
  const bp = value => Math.round((Number(value) || 0) * 10000);
  const padSet = (list, index, value) => { while (list.length < index) list.push(null); list[index] = value; };
  const tileNumber = pai => Number(String(pai || "").charAt(0));

  // V390: Miai's own way of showing a decision. Miai C pays +45/+15/-15/-45 pt
  // (bot weights [3,3,9,1]); one reward unit is 12500*16/(1.5*10000) pt.
  // E[V] is the mean of value_probs over [-6, 9]; an action's loss is
  // (best logit - its logit) x temperature (reward units per nat).
  const PT_PER_UNIT = 12500 * 16 / (1.5 * 10000);
  const VALUE_SUPPORT = [-6, 9];
  const round = (value, digits) => Math.round(value * 10 ** digits) / 10 ** digits;
  function viewFrom(result, bot = BOT) {
    const unit = ptPerUnit(bot);
    const merged = new Map();
    for (const candidate of result?.top_k || []) {
      const event = candidate.mjai;
      if (!event || !event.type) continue;
      const consumed = Array.isArray(event.consumed) ? event.consumed.slice().sort() : [];
      const key = [event.type, event.pai || "", consumed.join(",")].join("|");
      const item = merged.get(key) || { type: event.type, pai: event.pai || null, consumed, prob: 0, logit: -Infinity };
      item.prob += Number(candidate.prob) || 0;
      item.logit = Math.max(item.logit, Number(candidate.logit));
      merged.set(key, item);
    }
    const items = [...merged.values()].sort((a, b) => b.prob - a.prob);
    if (!items.length) return null;
    const best = Math.max(...items.map(item => item.logit));
    const temperature = Number(result.temperature);
    const values = Array.isArray(result.value_probs) ? result.value_probs : null;
    const ev = values && values.length > 1
      ? values.reduce((sum, p, i) => sum + p * (VALUE_SUPPORT[0] + i * (VALUE_SUPPORT[1] - VALUE_SUPPORT[0]) / (values.length - 1)), 0) * unit
      : null;
    return {
      ev: ev == null ? null : round(ev, 2),
      actions: items.filter((item, i) => i < 3 || item.prob >= 0.001).slice(0, 10).map(item => ({
        type: item.type, pai: item.pai, consumed: item.consumed,
        prob: round(item.prob * 100, 1),
        loss: Number.isFinite(temperature) && Number.isFinite(item.logit) ? round((best - item.logit) * temperature * unit, 2) : null
      }))
    };
  }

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

  const sumOf = (result, test) => (result?.top_k || []).reduce((sum, candidate) => sum + (candidate.mjai && test(candidate.mjai) ? Number(candidate.prob) || 0 : 0), 0);

  // NAGA huro codes: 0 pass, 1-3 chi (called tile low/middle/high), 4 pon, 5 daiminkan.
  function huroRowFrom(result) {
    const row = {};
    for (const candidate of result?.top_k || []) {
      const event = candidate.mjai;
      if (!event) continue;
      let code = null;
      if (event.type === "none") code = 0;
      else if (event.type === "pon") code = 4;
      else if (event.type === "daiminkan") code = 5;
      else if (event.type === "chi") {
        const called = tileNumber(event.pai), others = (event.consumed || []).map(tileNumber);
        code = others.every(n => called < n) ? 1 : others.every(n => called > n) ? 3 : 2;
      }
      if (code != null) row[code] = (row[code] || 0) + (Number(candidate.prob) || 0);
    }
    return Object.fromEntries(Object.entries(row).map(([code, value]) => [code, bp(value)]));
  }

  // Adds Miai as model index N (after the NAGA types) for the analysed seat:
  // discards with riichi, kan, tsumo/ron, nine-terminal draws and calls.
  function augmentReport(report, seat, results, sources, bot = BOT) {
    const copy = structuredClone(report);
    const index = modelNames(copy).length;
    const name = botOf(bot).name;
    copy.naga_types = { ...(copy.naga_types || {}), [index]: name };
    let decisions = 0;
    results.forEach((result, position) => {
      const source = sources[position];
      if (!source || !result?.acted) return;
      const entry = copy.pred?.[source.k]?.[source.i];
      const msg = message(entry);
      if (!entry || !msg) return;
      let used = false;
      if (isOwnTurn(msg, seat) && (entry.dahai_pred || entry.dahai_detail || Array.isArray(entry.kan))) {
        const { detail, best } = detailFrom(result);
        if (best && (entry.dahai_pred || entry.dahai_detail)) {
          if (!entry.dahai_detail || typeof entry.dahai_detail !== "object") entry.dahai_detail = {};
          entry.dahai_detail[index] = detail;
          if (Array.isArray(entry.dahai_pred)) padSet(entry.dahai_pred, index, null);
          if (Array.isArray(msg.pred_dahai)) padSet(msg.pred_dahai, index, best);
          if (Array.isArray(entry.reach)) padSet(entry.reach, index, detail[1].reduce((sum, value) => sum + value, 0));
          used = true;
        }
        if (Array.isArray(entry.kan)) {
          const ankan = bp(sumOf(result, event => event.type === "ankan")), kakan = bp(sumOf(result, event => event.type === "kakan"));
          padSet(entry.kan, index, { 0: Math.max(0, 10000 - ankan - kakan), 1: ankan, ...(kakan ? { 2: kakan } : {}) });
          used = true;
        }
        ["ankan", "kakan"].forEach(kind => {
          if (!Array.isArray(entry[`${kind}_pai`])) return;
          const choices = {};
          (result.top_k || []).forEach(candidate => {
            const event = candidate.mjai;
            if (event?.type !== kind) return;
            const tile = kind === "kakan" ? event.pai : (event.consumed || [])[0];
            if (tile) choices[tile] = (choices[tile] || 0) + bp(candidate.prob);
          });
          padSet(entry[`${kind}_pai`], index, choices);
        });
        if (Array.isArray(entry.kyushu)) padSet(entry.kyushu, index, bp(sumOf(result, event => event.type === "ryukyoku")));
      } else if (msg.actor !== seat && Array.isArray(entry.huro?.[seat])) {
        padSet(entry.huro[seat], index, huroRowFrom(result));
        used = true;
      }
      if (Array.isArray(entry.hora?.[seat])) {
        padSet(entry.hora[seat], index, bp(sumOf(result, event => event.type === "hora")));
        used = true;
      }
      if (!used) return;
      entry.miai_view = viewFrom(result, bot);
      decisions += 1;
    });
    copy.miai = { model: name, bot: botOf(bot).bot, seat, decisions, index };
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

  // Browser only. onProgress({stage:"download"|"analyze", done, total, fraction?, remainingMs?}).
  async function analyze(report, seat, { kyoku = null, onProgress = null, bot = BOT } = {}) {
    bot = botOf(bot).bot;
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
          modelBytes: modelBytes.slice(), wasmUrl, wgslUrl, seat, bot, topK: 64,
          backend: count === 1 ? "auto" : "wasm",
          eastOnly: report?.report_info?.hanchan === false
        }));
      }
      const results = Array(events.length).fill(null);
      let next = 0, done = 0;
      // V396: progress by work (events) with a time estimate. Speed is events per
      // millisecond per worker, measured on finished kyoku; kyoku still running
      // count as partly done, so the first short kyoku does not skew the estimate.
      const sizes = chunks.map(chunk => chunk.length);
      const totalWork = sizes.reduce((sum, size) => sum + size, 0) || 1;
      const running = new Map();
      let doneWork = 0, busy = 0;
      const now = () => (root.performance || Date).now();
      const estimate = () => {
        // Until a kyoku finishes, a measured PC speed (about 0.004 events/ms per worker) gives a rough figure.
        const speed = busy > 0 ? doneWork / busy : 0.003;
        let inflight = 0, remaining = 0;
        running.forEach(job => {
          const part = speed ? Math.min(job.size * 0.95, (now() - job.start) * speed) : 0;
          inflight += part;
          remaining += job.size - part;
        });
        for (let i = next; i < chunks.length; i += 1) remaining += sizes[i];
        return { fraction: Math.min(1, (doneWork + inflight) / totalWork), remainingMs: remaining / (speed * count), rough: busy === 0 };
      };
      const emit = () => onProgress?.({ stage: "analyze", done, total: chunks.length, ...estimate() });
      emit();
      const timer = root.setInterval ? root.setInterval(emit, 1000) : null;
      try {
        await Promise.all(clients.map(async client => {
          while (next < chunks.length) {
            const position = next++;
            const chunk = chunks[position];
            running.set(client, { size: sizes[position], start: now() });
            const output = await client.analyzeLog([{ type: "start_game" }, ...chunk.map(index => events[index])], { withOutcome: true });
            chunk.forEach((index, offset) => { results[index] = output[offset + 1]; });
            const job = running.get(client);
            running.delete(client);
            busy += now() - job.start;
            doneWork += job.size;
            done += 1;
            emit();
          }
        }));
      } finally {
        if (timer) root.clearInterval(timer);
      }
      const augmented = augmentReport(report, seat, results, sources, bot);
      augmented.miai.kyoku = Number.isInteger(kyoku) ? kyoku : null;
      return augmented;
    } finally {
      await Promise.allSettled(clients.map(client => client.close()));
    }
  }

  root.MinkiruMiaiV389 = Object.freeze({ MODEL_NAME, BOT, BOTS, ptPerUnit, MODEL_URL, MODEL_SHA256, seatEvents, kyokuChunks, augmentReport, detailFrom, huroRowFrom, viewFrom, modelNames, workerCount, analyze });
})(globalThis);
