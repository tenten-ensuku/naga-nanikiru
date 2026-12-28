(function attachNagaGeneratorV44(root) {
  "use strict";

  var HONOR_TO_APP = {
    E: "ji1",
    S: "ji2",
    W: "ji3",
    N: "ji4",
    P: "ji5",
    F: "ji6",
    C: "ji7"
  };

  var APP_TO_INDEX = {
    ji1: 27,
    ji2: 28,
    ji3: 29,
    ji4: 30,
    ji5: 31,
    ji6: 32,
    ji7: 33
  };

  var NAGA_CALL_TYPES = {
    chi: true,
    pon: true,
    daiminkan: true,
    minkan: true,
    ankan: true,
    kakan: true
  };

  var REPLAY_MELD_TYPES = {
    chi: true,
    pon: true,
    daiminkan: true,
    minkan: true,
    ankan: true,
    kakan: true
  };

  function own(object, key) {
    return object != null && Object.prototype.hasOwnProperty.call(object, key);
  }

  function asInteger(value) {
    var number = Number(value);
    return Number.isSafeInteger(number) ? number : null;
  }

  function validSeat(value) {
    var seat = asInteger(value);
    return seat != null && seat >= 0 && seat < 4 ? seat : null;
  }

  function optionalSceneIndex(url, name) {
    var raw = url.searchParams.get(name);
    if (raw == null || raw === "") return null;
    if (!/^[0-9]+$/.test(raw)) return null;
    var value = Number(raw);
    return Number.isSafeInteger(value) && value >= 0 ? value : null;
  }

  function safeDecoded(value) {
    try {
      return decodeURIComponent(value);
    } catch (_error) {
      return value;
    }
  }

  function validReportId(value) {
    return typeof value === "string"
      && value.length > 0
      && value.length <= 256
      && /^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(value);
  }

  function requireReportId(value) {
    var reportId = safeDecoded(String(value || ""));
    if (!validReportId(reportId)) {
      throw new TypeError("invalid NAGA report id");
    }
    return reportId;
  }

  function sceneUrl(reportId, tw, ts, tv) {
    var URLCtor = root.URL || (typeof URL !== "undefined" ? URL : null);
    if (!URLCtor) throw new Error("URL is unavailable");
    var url = new URLCtor("https://naga.dmv.nico/htmls/report_viewer.html");
    url.searchParams.set("report_id", reportId);
    if (tw != null) url.searchParams.set("tw", String(tw));
    if (ts != null) url.searchParams.set("ts", String(ts));
    if (tv != null) url.searchParams.set("tv", String(tv));
    return url.href;
  }

  function reportBaseUrl(reportId) {
    return sceneUrl(reportId, null, null, null);
  }

  function parseNagaUrl(input) {
    var URLCtor = root.URL || (typeof URL !== "undefined" ? URL : null);
    if (!URLCtor) throw new Error("URL is unavailable");

    var url;
    try {
      url = new URLCtor(String(input));
    } catch (_error) {
      throw new TypeError("invalid NAGA URL");
    }

    if (url.hostname.toLowerCase() !== "naga.dmv.nico") {
      throw new TypeError("non-NAGA domain");
    }
    if (url.protocol !== "https:" && url.protocol !== "http:") {
      throw new TypeError("invalid NAGA protocol");
    }

    var path = url.pathname.replace(/\/+$/, "");
    var parts = path.split("/").filter(Boolean);
    if (parts.length !== 2 || parts[0].toLowerCase() !== "htmls") {
      throw new TypeError("unsupported NAGA path");
    }

    var fileName = safeDecoded(parts[1]);
    var reportId;
    // NAGA also links report_viewer_v2.html (V384); every report_viewer*.html
    // carries the same report_id/tw/ts/tv and is stored as report_viewer.html.
    if (/^report_viewer(?:_v\d+)?\.html$/i.test(fileName)) {
      reportId = requireReportId(url.searchParams.get("report_id"));
    } else if (/\.html$/i.test(fileName)) {
      reportId = requireReportId(fileName.slice(0, -5));
    } else {
      throw new TypeError("unsupported NAGA report path");
    }

    var tw = optionalSceneIndex(url, "tw");
    var ts = optionalSceneIndex(url, "ts");
    var tv = optionalSceneIndex(url, "tv");
    var canonicalSceneUrl = sceneUrl(reportId, tw, ts, tv);
    var dedupeBase = reportBaseUrl(reportId);
    return {
      reportId: reportId,
      tw: tw,
      ts: ts,
      tv: tv,
      canonicalSceneUrl: canonicalSceneUrl,
      canonicalUrl: canonicalSceneUrl,
      dedupeBase: dedupeBase,
      dedupeKey: reportId,
      jsonUrl: "https://naga.dmv.nico/reports/" + encodeURIComponent(reportId) + ".json",
      originalUrl: url.href
    };
  }

  function parseTile(value) {
    if (typeof value !== "string") return null;
    var token = value.trim();
    var appMatch = /^(man|pin|sou)([1-9])$/.exec(token);
    if (appMatch) {
      return {
        app: appMatch[1] + appMatch[2],
        index: appMatch[1] === "man"
          ? Number(appMatch[2]) - 1
          : appMatch[1] === "pin"
            ? 9 + Number(appMatch[2]) - 1
            : 18 + Number(appMatch[2]) - 1,
        red: false
      };
    }

    var redAppMatch = /^aka([1-3])$/.exec(token);
    if (redAppMatch) {
      var redSuit = ["m", "p", "s"][Number(redAppMatch[1]) - 1];
      return {
        app: token,
        index: redSuit === "m" ? 4 : redSuit === "p" ? 13 : 22,
        red: true
      };
    }

    if (own(APP_TO_INDEX, token)) {
      return { app: token, index: APP_TO_INDEX[token], red: false };
    }

    var suited = /^([1-9])([mps])$/.exec(token);
    if (suited) {
      var number = Number(suited[1]);
      var suitOffset = suited[2] === "m" ? 0 : suited[2] === "p" ? 9 : 18;
      return {
        app: (suited[2] === "m" ? "man" : suited[2] === "p" ? "pin" : "sou") + number,
        index: suitOffset + number - 1,
        red: false
      };
    }

    var red = /^5([mps])r$/.exec(token);
    if (red) {
      return {
        app: red[1] === "m" ? "aka1" : red[1] === "p" ? "aka2" : "aka3",
        index: red[1] === "m" ? 4 : red[1] === "p" ? 13 : 22,
        red: true
      };
    }

    if (own(HONOR_TO_APP, token)) {
      return {
        app: HONOR_TO_APP[token],
        index: APP_TO_INDEX[HONOR_TO_APP[token]],
        red: false
      };
    }

    return null;
  }

  function tileToAppCode(value) {
    var parsed = parseTile(value);
    return parsed ? parsed.app : null;
  }

  function tileIndex(value) {
    var parsed = parseTile(value);
    return parsed ? parsed.index : null;
  }

  function standardAppCode(index) {
    if (!Number.isInteger(index) || index < 0 || index > 33) return null;
    if (index < 9) return "man" + (index + 1);
    if (index < 18) return "pin" + (index - 9 + 1);
    if (index < 27) return "sou" + (index - 18 + 1);
    return "ji" + (index - 27 + 1);
  }

  function modelNames(report) {
    var source = report && report.naga_types;
    if (Array.isArray(source)) return source.map(function (name) { return String(name); });
    if (!source || typeof source !== "object") return [];
    var keys = Object.keys(source)
      .filter(function (key) { return /^[0-9]+$/.test(key); })
      .sort(function (left, right) { return Number(left) - Number(right); });
    return keys.map(function (key) { return String(source[key]); });
  }

  function getMessage(entry) {
    if (!entry || !entry.info || !entry.info.msg || typeof entry.info.msg !== "object") {
      return null;
    }
    return entry.info.msg;
  }

  function appList(values) {
    if (!Array.isArray(values)) return [];
    return values.map(tileToAppCode).filter(Boolean);
  }

  function sameTile(left, right) {
    if (left === right) return true;
    var leftIndex = tileIndex(left);
    var rightIndex = tileIndex(right);
    return leftIndex != null && leftIndex === rightIndex;
  }

  function removeTile(hand, value) {
    var exact = hand.indexOf(value);
    if (exact >= 0) {
      hand.splice(exact, 1);
      return true;
    }
    for (var index = 0; index < hand.length; index += 1) {
      if (sameTile(hand[index], value)) {
        hand.splice(index, 1);
        return true;
      }
    }
    return false;
  }

  // A legacy question can contain the two/three tiles used by the current
  // call in handBeforeDraw even though the same tiles are also represented in
  // the latest meld.  Keep this repair display-only and apply it only when
  // the question itself is the discard immediately following that call.
  function isImmediateCallDiscardQuestion(question) {
    if (!question || question.decisionType !== "discard") return false;
    var predictionType = String(question.predictionType || "");
    var melds = Array.isArray(question.melds) ? question.melds : [];
    var handBeforeDraw = Array.isArray(question.handBeforeDraw) ? question.handBeforeDraw : [];
    var hasNoDraw = question.draw == null || question.draw === ""
      || (Array.isArray(question.draw) && question.draw.length === 0);
    // Legacy shared rows did not persist predictionType/immediateCallDiscard.
    // A discard with an existing meld, no draw, and a shortened concealed hand
    // is the discard immediately following that call.  Do not infer this from
    // meld count alone: later drawn discards have a draw tile and must use the
    // ordinary layout.
    var isLegacyImmediate = melds.length > 0
      && hasNoDraw
      && handBeforeDraw.length > 0
      && handBeforeDraw.length < 13
      && question.actualDiscard != null;
    return question.immediateCallDiscard === true
      || question.handMaskMode === "original-with-meld-overlay"
      || Boolean(NAGA_CALL_TYPES[predictionType])
      || isLegacyImmediate;
  }

  function meldDisplayTiles(meld) {
    if (!meld || typeof meld !== "object") return [];
    var consumed = Array.isArray(meld.consumed)
      ? meld.consumed.map(tileToAppCode).filter(Boolean)
      : [];
    if (meld.type === "ankan") return consumed;
    return [tileToAppCode(meld.pai), ...consumed].filter(Boolean);
  }

  function immediateCallMeldIndex(question) {
    if (!isImmediateCallDiscardQuestion(question)) return -1;
    var expectedType = String(question.predictionType || "");
    var melds = Array.isArray(question.melds) ? question.melds : [];
    if (!expectedType) {
      // Legacy rows have no predictionType, but their final meld is the call
      // that produced the current immediate-discard snapshot.
      return melds.length ? melds.length - 1 : -1;
    }
    for (var index = melds.length - 1; index >= 0; index -= 1) {
      var meld = melds[index];
      var actualType = meld ? String(meld.type || "") : "";
      var isOpenKanAlias = (actualType === "minkan" || actualType === "daiminkan")
        && (expectedType === "minkan" || expectedType === "daiminkan");
      if (meld && (actualType === expectedType || isOpenKanAlias)) return index;
    }
    return -1;
  }

  function currentImmediateMeld(question) {
    var index = immediateCallMeldIndex(question);
    var melds = Array.isArray(question && question.melds) ? question.melds : [];
    return index >= 0 ? melds[index] : null;
  }

  function immediateCallPreviousMeldCount(question) {
    if (!isImmediateCallDiscardQuestion(question)) return null;
    var rawPrevious = question.immediateCallPreviousMeldCount;
    var explicit = rawPrevious == null || rawPrevious === "" ? NaN : Number(rawPrevious);
    if (Number.isSafeInteger(explicit) && explicit >= 0) return explicit;
    var index = immediateCallMeldIndex(question);
    if (index >= 0) return index;
    var melds = Array.isArray(question.melds) ? question.melds : [];
    return Math.max(0, melds.length - 1);
  }

  function immediateCallSlotCount(question) {
    var previousMeldCount = immediateCallPreviousMeldCount(question);
    if (previousMeldCount == null) return null;
    // The pre-call concealed area is the normal area for the melds that were
    // already open. The current call creates the holes inside that area.
    return Math.max(1, 13 - previousMeldCount * 3);
  }

  function displayConcealedHand(question) {
    var source = Array.isArray(question && question.handBeforeDraw)
      ? question.handBeforeDraw.map(tileToAppCode).filter(Boolean)
      : [];
    var currentMeld = currentImmediateMeld(question);
    var consumed = currentMeld && Array.isArray(currentMeld.consumed)
      ? currentMeld.consumed.map(tileToAppCode).filter(Boolean)
      : [];
    if (!currentMeld || !consumed.length) return source.slice();

    // After a call and before its discard, the physical hand consists of 14
    // tiles including all meld tiles.  If the saved hand is exactly larger by
    // the current meld's own consumed tiles, it is the old pre-call duplicate
    // representation.  A canonical replay snapshot already has the expected
    // count and is returned untouched.
    // A kan occupies one group, not four concealed-hand slots. Its extra
    // physical tile is balanced by the replacement draw.
    var meldCount = Array.isArray(question.melds) ? question.melds.length : 0;
    var kanBeforeReplacementDraw = /^(daiminkan|minkan|ankan|kakan)$/.test(String(question.predictionType || "")) && !question.draw;
    var expectedClosedCount = Math.max(0, (kanBeforeReplacementDraw ? 13 : 14) - meldCount * 3 - (question.draw ? 1 : 0));
    if (source.length !== expectedClosedCount + consumed.length) return source.slice();

    var display = source.slice();
    var removed = consumed.reduce(function (count, tile) {
      return count + (removeTile(display, tile) ? 1 : 0);
    }, 0);
    return removed === consumed.length ? display : source.slice();
  }

  // For the single event immediately after a call, preserve the pre-call
  // positions. The slot count is the ordinary concealed-hand count for the
  // melds that were already open: 13 for the first call, then 10, 7, ... for
  // the second, third, ... call. The consumed tiles are represented by null
  // slots instead of being spliced out, so the tiles to their right never
  // shift left.
  function displayConcealedHandSlots(question, sortTiles) {
    if (!question || !isImmediateCallDiscardQuestion(question)) return null;

    var explicit = Array.isArray(question.displayHandSlots)
      ? question.displayHandSlots
      : null;
    var expectedSlotCount = immediateCallSlotCount(question);
    var currentMeld = currentImmediateMeld(question);
    var consumed = currentMeld && Array.isArray(currentMeld.consumed)
      ? currentMeld.consumed.map(tileToAppCode).filter(Boolean)
      : [];
    var source = explicit || (Array.isArray(question.handBeforeMeld)
      ? question.handBeforeMeld
      : null);
    if (!source && currentMeld && consumed.length && Array.isArray(question.handBeforeDraw)) {
      var postCallHand = question.handBeforeDraw;
      // Older synchronized rows kept only the remaining concealed tiles. Add
      // the current call's consumed self tiles to a display-only copy so
      // sorting can recover the pre-call positions before replacing them with
      // holes. For a second/third/fourth call, the target is 10/7/4 slots,
      // not 13 slots.
      var targetSlotCount = expectedSlotCount || 13;
      if (postCallHand.length === targetSlotCount - consumed.length) {
        source = postCallHand.concat(consumed);
      } else if (postCallHand.length === targetSlotCount) {
        // Some legacy rows retained the duplicate pre-call snapshot instead.
        source = postCallHand;
      }
    }
    if (!Array.isArray(source) || source.length < 1 || source.length > 13) return null;
    if (!explicit && expectedSlotCount != null && source.length !== expectedSlotCount) return null;

    // The pre-call snapshot is replay order, not display order.  The UI
    // passes the same sorter used by ordinary concealed-hand rendering so
    // the holes are located after normal riichi sorting, while the original
    // 13 logical slots are still preserved.  Explicit slots are already
    // display-positioned and must not be sorted again.
    if (!explicit && typeof sortTiles === "function") {
      var sortedSource = sortTiles(source.slice());
      if (!Array.isArray(sortedSource) || sortedSource.length !== source.length) return null;
      source = sortedSource;
    }

    var slots = source.map(function (tile) {
      return tile == null ? null : tileToAppCode(tile);
    });
    for (var sourceIndex = 0; sourceIndex < source.length; sourceIndex += 1) {
      if (source[sourceIndex] != null && slots[sourceIndex] == null) return null;
    }

    if (explicit) return slots;

    if (!currentMeld || !consumed.length) return null;

    var usedIndexes = [];
    for (var consumedIndex = 0; consumedIndex < consumed.length; consumedIndex += 1) {
      var consumedTile = consumed[consumedIndex];
      var exactIndex = -1;
      var fallbackIndex = -1;
      for (var slotIndex = 0; slotIndex < slots.length; slotIndex += 1) {
        if (usedIndexes.indexOf(slotIndex) >= 0 || slots[slotIndex] == null) continue;
        if (slots[slotIndex] === consumedTile) {
          exactIndex = slotIndex;
          break;
        }
        if (fallbackIndex < 0 && sameTile(slots[slotIndex], consumedTile)) fallbackIndex = slotIndex;
      }
      var matchedIndex = exactIndex >= 0 ? exactIndex : fallbackIndex;
      if (matchedIndex < 0) return null;
      usedIndexes.push(matchedIndex);
    }

    usedIndexes.forEach(function (index) { slots[index] = null; });
    return slots;
  }

  function cloneMeld(meld) {
    return {
      type: meld.type,
      pai: meld.pai || null,
      consumed: Array.isArray(meld.consumed) ? meld.consumed.slice() : []
    };
  }

  function applyMeld(state, message) {
    var actor = validSeat(message && message.actor);
    if (actor == null || !REPLAY_MELD_TYPES[message.type]) return;

    var consumed = appList(message.consumed);
    var called = tileToAppCode(message.pai);
    if (!called && consumed.length) called = consumed[0];

    if (message.type === "kakan") {
      var upgradeIndex = state.melds[actor].findIndex(function (meld) {
        return tileIndex(meld.pai) != null && tileIndex(called) === tileIndex(meld.pai)
          && (meld.type === "pon" || meld.type === "kakan");
      });
      if (upgradeIndex >= 0) {
        var upgraded = state.melds[actor][upgradeIndex];
        // NAGA uses consumed=the already exposed pon (3 tiles), pai=the
        // added fourth tile. Older fixtures use consumed=[added tile].
        // Neither form creates a second group or removes the exposed pon
        // from the concealed hand a second time.
        if (consumed.length === 3) {
          removeTile(state.hands[actor], called);
          upgraded.consumed = consumed.slice();
        } else if (consumed.length === 1) {
          removeTile(state.hands[actor], consumed[0]);
          upgraded.consumed = upgraded.consumed.concat(consumed);
        } else {
          upgraded.consumed = []; // Invalid evidence is rejected by validation.
        }
        upgraded.type = "kakan";
        upgraded.pai = called || upgraded.pai;
        return;
      }
    }

    consumed.forEach(function (tile) {
      removeTile(state.hands[actor], tile);
    });

    state.melds[actor].push({
      type: message.type,
      pai: called || null,
      consumed: consumed
    });
  }

  function replayKyoku(entries, targetTv, seat) {
    var list = Array.isArray(entries) ? entries : [];
    var targetSeat = validSeat(seat);
    if (targetSeat == null) throw new RangeError("seat must be 0..3");
    var target = asInteger(targetTv);
    if (target == null || target < 0) target = list.length;

    var startIndex = -1;
    var startMessage = null;
    for (var findIndex = 0; findIndex < list.length; findIndex += 1) {
      var findMessage = getMessage(list[findIndex]);
      if (findMessage && findMessage.type === "start_kyoku") {
        startIndex = findIndex;
        startMessage = findMessage;
        break;
      }
    }

    var state = {
      hands: [[], [], [], []],
      melds: [[], [], [], []],
      reached: [false, false, false, false],
      doraMarker: startMessage ? tileToAppCode(startMessage.dora_marker) : null
    };

    if (startMessage && Array.isArray(startMessage.tehais)) {
      for (var initialSeat = 0; initialSeat < 4; initialSeat += 1) {
        state.hands[initialSeat] = appList(startMessage.tehais[initialSeat]);
      }
    }

    var processUntil = Math.min(target, list.length);
    var firstAction = Math.max(0, startIndex + 1);
    for (var index = firstAction; index < processUntil; index += 1) {
      var message = getMessage(list[index]);
      if (!message) continue;
      var actor = validSeat(message.actor);

      if (message.type === "tsumo" && actor != null) {
        var draw = tileToAppCode(message.pai);
        if (draw) state.hands[actor].push(draw);
      } else if (message.type === "dahai" && actor != null) {
        var discard = tileToAppCode(message.pai);
        if (discard) removeTile(state.hands[actor], discard);
      } else if (REPLAY_MELD_TYPES[message.type]) {
        applyMeld(state, message);
      }

      if (actor != null && message.reached === true) state.reached[actor] = true;
      if (actor != null && message.type === "reach") state.reached[actor] = true;
    }

    var hands = state.hands.map(function (hand) { return hand.slice(); });
    var melds = state.melds.map(function (seatMelds) {
      return seatMelds.map(cloneMeld);
    });
    var lastAction = target < list.length ? list[target] : null;
    return {
      seat: targetSeat,
      targetTv: target,
      hand: hands[targetSeat].slice(),
      concealed: hands[targetSeat].slice(),
      handBeforeDraw: hands[targetSeat].slice(),
      melds: melds[targetSeat].map(cloneMeld),
      allHands: hands,
      allConcealed: hands,
      allMelds: melds,
      doraMarker: state.doraMarker,
      reached: state.reached[targetSeat],
      lastAction: lastAction,
      beforeAction: true,
      processedThrough: Math.max(-1, processUntil - 1),
      hasStartKyoku: startIndex >= 0
    };
  }

  function numericKeys(object) {
    if (!object || typeof object !== "object") return [];
    return Object.keys(object)
      .filter(function (key) { return /^[0-9]+$/.test(key); })
      .sort(function (left, right) { return Number(left) - Number(right); });
  }

  function huroRows(huro) {
    if (Array.isArray(huro)) return huro.slice();
    return numericKeys(huro).map(function (key) { return huro[key]; });
  }

  function huroValue(row, code) {
    if (!row || typeof row !== "object") return 0;
    var value = row[String(code)];
    return Number.isFinite(Number(value)) ? Number(value) : 0;
  }

  function huroCodes(rows) {
    var codes = { "0": true };
    rows.forEach(function (row) {
      numericKeys(row).forEach(function (key) { codes[key] = true; });
    });
    return Object.keys(codes)
      .map(Number)
      .sort(function (left, right) { return left - right; });
  }

  function percentFromBasisPoints(value) {
    var number = Number(value);
    return Number.isFinite(number) ? number / 100 : 0;
  }

  function callLabel(code) {
    if (code === 0) return "スルー";
    if (code >= 1 && code <= 3) return "チー";
    if (code === 4) return "ポン";
    return "カン";
  }

  function callActionForCode(code) {
    var numericCode = Number(code);
    if (!Number.isFinite(numericCode) || numericCode === 0) return "pass";
    return numericCode >= 5 ? "kan" : "call";
  }

  function callActionLabel(action) {
    if (action === "kan") return "カン";
    if (action === "call") return "鳴く";
    return "スルー";
  }

  function callCodeForMessage(message) {
    if (!message) return 0;
    if (message.type === "chi") {
      var chiKind = asInteger(message.kind);
      return chiKind != null && chiKind > 0 ? chiKind : 1;
    }
    if (message.type === "pon") return 4;
    if (message.type === "daiminkan" || message.type === "minkan") return 5;
    if (message.type === "ankan") return 6;
    if (message.type === "kakan") return 7;
    return 0;
  }

  function callActionValue(rows, kanRows, modelIndex, action) {
    var total = 0;
    var row = Array.isArray(rows) ? rows[modelIndex] : null;
    var kanRow = Array.isArray(kanRows) ? kanRows[modelIndex] : null;
    if (action === "pass") {
      total += huroValue(row, 0);
      total += huroValue(kanRow, 0);
    } else if (action === "call") {
      for (var code = 1; code <= 4; code += 1) total += huroValue(row, code);
    } else {
      for (var huroCode = 5; huroCode <= 99; huroCode += 1) total += huroValue(row, huroCode);
      // The NAGA viewer uses 1 for ankan and 2 for kakan.
      total += huroValue(kanRow, 1) + huroValue(kanRow, 2);
    }
    return total;
  }

  function callActionOptions(rows, kanRows, count) {
    var huroCodeList = huroCodes(rows);
    var hasCall = huroCodeList.some(function (code) { return code >= 1 && code <= 4; });
    var hasKan = huroCodeList.some(function (code) { return code >= 5; })
      || (Array.isArray(kanRows) && kanRows.some(function (row) { return own(row, "1") || own(row, "2"); }));
    var actions = ["pass"];
    if (hasCall) actions.push("call");
    if (hasKan) actions.push("kan");
    return actions.map(function (action) {
      return {
        action: action,
        label: callActionLabel(action),
        rawCodes: action === "pass" ? [0] : action === "call" ? [1, 2, 3, 4] : [5, 6, 7],
        values: Array.from({ length: count }, function (_unused, modelIndex) {
          return percentFromBasisPoints(callActionValue(rows, kanRows, modelIndex, action));
        })
      };
    });
  }

  function bestCallActions(options, count) {
    return Array.from({ length: count }, function (_unused, modelIndex) {
      return options.reduce(function (best, option) {
        return Number(option.values[modelIndex] || 0) > Number(best.values[modelIndex] || 0) ? option : best;
      }, options[0] || { action: "pass", values: [0] }).action;
    });
  }

  function bestCallCodes(options, count) {
    return Array.from({ length: count }, function (_unused, modelIndex) {
      // NAGA compares individual huro kinds, including each chi shape. Equal
      // probabilities select the later numeric kind, as in its graph renderer.
      var best = options.reduce(function (best, option) {
        return !best || Number(option.values[modelIndex] || 0) >= Number(best.values[modelIndex] || 0) ? option : best;
      }, null);
      return best ? best.code : null;
    });
  }

  function callActionProbabilityMap(options, count) {
    var map = { pass: [], call: [], kan: [] };
    options.forEach(function (option) {
      map[option.action] = Array.from({ length: count }, function (_unused, modelIndex) {
        return Number(option.values[modelIndex] || 0);
      });
    });
    return map;
  }

  function rawCallOptions(rows, kanRows, count) {
    var codes = huroCodes(rows);
    var options = codes.map(function (code) {
      return {
        code: code,
        label: callLabel(code),
        values: Array.from({ length: count }, function (_unused, modelIndex) {
          return percentFromBasisPoints(code === 0 ? callActionValue(rows, kanRows, modelIndex, "pass") : huroValue(Array.isArray(rows) ? rows[modelIndex] : null, code));
        })
      };
    });
    [1, 2].forEach(function (kanCode) {
      if (!Array.isArray(kanRows) || !kanRows.some(function (row) { return own(row, String(kanCode)); })) return;
      options.push({
        code: kanCode === 1 ? 6 : 7,
        label: "カン",
        values: Array.from({ length: count }, function (_unused, modelIndex) {
          return percentFromBasisPoints(huroValue(kanRows[modelIndex], kanCode));
        })
      });
    });
    return options;
  }

  function inferKanTile(entries, targetTv, seat, snapshot, message) {
    for (var index = targetTv + 1; index < entries.length; index += 1) {
      var nextMessage = getMessage(entries[index]);
      if (!nextMessage) continue;
      if ((nextMessage.type === "ankan" || nextMessage.type === "minkan" || nextMessage.type === "daiminkan" || nextMessage.type === "kakan")
        && validSeat(nextMessage.actor) === seat) {
        if (nextMessage.type === "kakan" && nextMessage.pai) return tileToAppCode(nextMessage.pai);
        var consumed = appList(nextMessage.consumed);
        if (consumed.length) return consumed[0];
        return tileToAppCode(nextMessage.pai);
      }
      if (nextMessage.type === "tsumo" && index > targetTv + 1) break;
    }
    var counts = {};
    (snapshot && snapshot.handBeforeDraw || []).forEach(function (tile) {
      var index = tileIndex(tile);
      if (index != null) counts[index] = (counts[index] || 0) + 1;
    });
    if (message && message.type === "tsumo") {
      var drawnIndex = tileIndex(message.pai);
      if (drawnIndex != null) counts[drawnIndex] = (counts[drawnIndex] || 0) + 1;
    }
    var kanIndex = Object.keys(counts).find(function (key) { return counts[key] >= 4; });
    if (kanIndex == null) {
      // A passed kakan has no following call event. Match a held tile to an
      // existing pon; do not invent a target when several pons are eligible.
      var added = (snapshot && snapshot.melds || []).filter(function (meld) {
        return meld.type === "pon" && counts[tileIndex(meld.pai)] > 0;
      });
      if (added.length === 1) kanIndex = tileIndex(added[0].pai);
    }
    return kanIndex == null ? null : standardAppCode(Number(kanIndex));
  }

  function inferActualCall(entries, targetTv, seat) {
    for (var index = targetTv + 1; index < entries.length; index += 1) {
      var message = getMessage(entries[index]);
      if (!message) continue;
      if (NAGA_CALL_TYPES[message.type]) {
        return {
          called: validSeat(message.actor) === seat,
          code: validSeat(message.actor) === seat ? callCodeForMessage(message) : 0,
          type: validSeat(message.actor) === seat ? message.type : null
        };
      }
      if (message.type === "tsumo") {
        return { called: false, code: 0, type: null };
      }
    }
    return { called: false, code: 0, type: null };
  }

  function normalizeSpec(spec, report) {
    if (typeof spec === "string") return parseNagaUrl(spec);
    if (spec && typeof spec.nagaUrl === "string") {
      var parsed = parseNagaUrl(spec.nagaUrl);
      spec = Object.assign({}, parsed, spec);
    }

    var reportId = spec && spec.reportId;
    if (!reportId && report) {
      reportId = report.reportId || report.report_id || report.id || report.haihu_id;
    }
    if (reportId != null) reportId = requireReportId(reportId);

    var tw = validSeat(spec && spec.tw);
    var ts = asInteger(spec && spec.ts);
    var tv = asInteger(spec && spec.tv);
    if (ts == null || ts < 0) ts = null;
    if (tv == null || tv < 0) tv = null;

    var canonicalSceneUrl = spec && spec.canonicalSceneUrl;
    if (!canonicalSceneUrl && reportId) {
      canonicalSceneUrl = sceneUrl(reportId, tw, ts, tv);
    }

    return {
      reportId: reportId || null,
      tw: tw,
      ts: ts,
      tv: tv,
      canonicalSceneUrl: canonicalSceneUrl || null
    };
  }

  function modelCountFor(report, rows, predictions) {
    return Math.max(
      modelNames(report).length,
      Array.isArray(rows) ? rows.length : 0,
      Array.isArray(predictions) ? predictions.length : 0
    );
  }

  // NAGA viewer 1.2.2: dahai_detail contains [dama, riichi] over 37 tiles.
  // Keep basis points for extraction; the viewer merges red fives into 34 tiles.
  function discardDetailV349(action, index) {
    var detail = action && action.dahai_detail && action.dahai_detail[index];
    return Array.isArray(detail) && detail.length === 2 && detail.every(function (row) {
      return Array.isArray(row) && row.length === 37 && row.every(function (value) {
        return typeof value === "number" && Number.isFinite(value) && value >= 0;
      });
    }) ? detail : null;
  }

  function discardRowsV349(action) {
    var legacy = Array.isArray(action && action.dahai_pred) ? action.dahai_pred : [];
    var details = Array.isArray(action && action.dahai_detail) ? action.dahai_detail : [];
    return Array.from({ length: Math.max(legacy.length, details.length) }, function (_, index) {
      var detail = discardDetailV349(action, index);
      if (!detail) return legacy[index];
      var row = detail[0].map(function (value, tile) { return value + detail[1][tile]; });
      row[4] += row[34]; row[13] += row[35]; row[22] += row[36];
      return row.slice(0, 34);
    });
  }

  function ownTurnRecommendationV349(action, message, index) {
    var detail = discardDetailV349(action, index), tile = parseTile(message.pred_dahai && message.pred_dahai[index]);
    if (!detail || !tile) return null;
    var column = tile.red ? 34 + Math.floor(tile.index / 9) : tile.index;
    var dama = detail[0][column], reach = detail[1][column];
    var best = { action: reach > dama ? "reach" : "dahai", value: Math.max(dama, reach) };
    var alternatives = [["hora", action.hora && action.hora[message.actor] && action.hora[message.actor][index]], ["kyushu", action.kyushu && action.kyushu[index]]];
    ["ankan", "kakan"].forEach(function (kind) {
      var choices = action[kind + "_pai"] && action[kind + "_pai"][index];
      Object.values(choices || {}).forEach(function (value) { alternatives.push([kind, value]); });
    });
    alternatives.forEach(function (choice) {
      if (choice[1] != null && Number(choice[1]) > best.value) best = {action: choice[0], value: Number(choice[1])};
    });
    return best.action;
  }

  function probabilityMatrix(rows, predictions, observedTiles, count) {
    var probabilities = {};
    for (var tileNumber = 0; tileNumber < 34; tileNumber += 1) {
      var standard = standardAppCode(tileNumber);
      probabilities[standard] = Array.from({ length: count }, function (_unused, modelIndex) {
        var row = Array.isArray(rows) ? rows[modelIndex] : null;
        return percentFromBasisPoints(Array.isArray(row) ? row[tileNumber] : 0);
      });
    }

    (observedTiles || []).forEach(function (tile) {
      var parsed = parseTile(tile);
      if (!parsed || !parsed.red) return;
      var standard = standardAppCode(parsed.index);
      probabilities[parsed.app] = probabilities[standard]
        ? probabilities[standard].slice()
        : Array.from({ length: count }, function () { return 0; });
    });
    return probabilities;
  }

  // NAGA viewer 1.3.x: dahai_adj / dahai_loss / dahai_bad_conf (/ dahai_flag)
  // are [dama, riichi] x 37 tiles per model, scaled by 10000. adj is the
  // loss-corrected recommendation; the raw one stays in dahai_pred/detail.
  // Per tile the viewer reports the variant (dama/riichi, red/normal) with the
  // highest adj, and a bad move is loss >= loss_ge and conf >= conf_ge.
  function lossEvaluationV382(report, action, rawProbabilities, observedTiles, count) {
    var adj = action && action.dahai_adj, loss = action && action.dahai_loss, conf = action && action.dahai_bad_conf, flag = action && action.dahai_flag;
    if (!Array.isArray(adj) || !Array.isArray(loss) || !Array.isArray(conf)) return null;
    var types = report && report.eval_info && report.eval_info.types || {};
    var rules = Array.from({ length: count }, function (_unused, modelIndex) {
      var type = types[modelIndex] || types[String(modelIndex)] || {};
      var rule = type.bad_rule || {};
      var lossGe = Number(rule.loss_ge), confGe = Number(rule.conf_ge), ptMult = Number(type.pt_mult) || 30;
      if (!Array.isArray(adj[modelIndex]) || !Number.isFinite(lossGe) || !Number.isFinite(confGe)) return null;
      return { lossGe: lossGe, confGe: confGe, ptMult: ptMult, evalVersion: type.eval_version ? String(type.eval_version) : null };
    });
    if (!rules.some(Boolean)) return null;
    var cell = function (table, modelIndex, row, column) {
      var rows = Array.isArray(table) ? table[modelIndex] : null;
      var values = Array.isArray(rows) ? rows[row] : null;
      var value = Array.isArray(values) ? values[column] : null;
      return value == null || !Number.isFinite(Number(value)) ? null : Number(value);
    };
    var columns = function (tileNumber) {
      return tileNumber === 4 ? [4, 34] : tileNumber === 13 ? [13, 35] : tileNumber === 22 ? [22, 36] : [tileNumber];
    };
    var round = function (value, digits) { var scale = Math.pow(10, digits); return Math.round(value * scale) / scale; };
    var probabilities = {}, tiles = {};
    for (var tileNumber = 0; tileNumber < 34; tileNumber += 1) {
      var standard = standardAppCode(tileNumber);
      var any = false;
      var entries = rules.map(function (rule, modelIndex) {
        if (!rule) return null;
        var total = null, best = null, bestByRow = [null, null];
        [0, 1].forEach(function (row) {
          columns(tileNumber).forEach(function (column) {
            var value = cell(adj, modelIndex, row, column);
            if (value == null) return;
            total = (total || 0) + value;
            if (!best || value > best.value) best = { row: row, column: column, value: value };
            if (!bestByRow[row] || value > bestByRow[row].value) bestByRow[row] = { row: row, column: column, value: value };
          });
        });
        if (total == null) return null;
        any = true;
        var judge = function (pick) {
          var lossValue = (cell(loss, modelIndex, pick.row, pick.column) || 0) / 10000;
          var confValue = (cell(conf, modelIndex, pick.row, pick.column) || 0) / 10000;
          var flagValue = cell(flag, modelIndex, pick.row, pick.column);
          var bad = flagValue != null ? flagValue > 0 : lossValue >= rule.lossGe && confValue >= rule.confGe;
          return { lossPt: round(lossValue * rule.ptMult, 2), conf: round(confValue * 100, 1), bad: bad };
        };
        var result = Object.assign({ total: total }, judge(best));
        // V410: a riichi decision keeps both variants, so riichi vs dama is judged by its own loss.
        if (bestByRow[0] && bestByRow[1]) result.variants = { dama: judge(bestByRow[0]), riichi: judge(bestByRow[1]) };
        return result;
      });
      probabilities[standard] = Array.from({ length: count }, function (_unused, modelIndex) {
        var entry = entries[modelIndex];
        return entry ? percentFromBasisPoints(entry.total) : (rawProbabilities[standard] ? rawProbabilities[standard][modelIndex] : 0);
      });
      if (any) {
        tiles[standard] = entries.map(function (entry) {
          if (!entry) return null;
          var out = { lossPt: entry.lossPt, conf: entry.conf, bad: entry.bad };
          if (entry.variants) out.variants = entry.variants;
          return out;
        });
      }
    }
    (observedTiles || []).forEach(function (tile) {
      var parsed = parseTile(tile);
      if (!parsed || !parsed.red) return;
      var standard = standardAppCode(parsed.index);
      if (probabilities[standard]) probabilities[parsed.app] = probabilities[standard].slice();
      if (tiles[standard]) tiles[parsed.app] = tiles[standard].map(function (entry) { return entry ? JSON.parse(JSON.stringify(entry)) : null; });
    });
    return {
      probabilities: probabilities,
      evaluation: {
        version: 1,
        models: rules.map(function (rule) {
          return rule ? { lossPtThreshold: round(rule.lossGe * rule.ptMult, 2), confThreshold: round(rule.confGe * 100, 1), evalVersion: rule.evalVersion } : null;
        }),
        tiles: tiles
      }
    };
  }

  function recommendationModels(report, predictions, rows, actualIndex, count) {
    var names = modelNames(report);
    return Array.from({ length: count }, function (_unused, modelIndex) {
      var recommendation = tileToAppCode(Array.isArray(predictions) ? predictions[modelIndex] : null);
      var row = Array.isArray(rows) ? rows[modelIndex] : null;
      return {
        name: names[modelIndex] || "モデル" + (modelIndex + 1),
        recommendation: recommendation,
        label: recommendation,
        actualProbability: percentFromBasisPoints(Array.isArray(row) ? row[actualIndex] : 0)
      };
    });
  }

  function hasActualReachAfterPrediction(entries, predictionIndex, targetSeat) {
    var index = asInteger(predictionIndex);
    var seat = validSeat(targetSeat);
    if (index == null || index < 0 || seat == null || !Array.isArray(entries)) return false;
    // NAGA records the player's real reach as a separate event immediately
    // after the prediction-bearing action and before the following discard.
    // Keep the window short so a later unrelated reach is never attached.
    for (var next = index + 1; next < Math.min(entries.length, index + 4); next += 1) {
      var message = getMessage(entries[next]);
      if (!message) continue;
      if (message.type === "reach" && validSeat(message.actor) === seat) return true;
      // A later turn's declaration must never become this discard's choice.
      if (message.type === "dahai" || message.type === "tsumo") return false;
    }
    return false;
  }

  function commonCandidate(reportId, seat, ts, tv, decisionType, report, snapshot) {
    var playerNames = report && report.player_info && report.player_info.name;
    var player = Array.isArray(playerNames) ? playerNames[seat] || null : null;
    return {
      id: reportId + "|" + seat + "|" + ts + "|" + tv + "|" + decisionType,
      nagaUrl: sceneUrl(reportId, seat, ts, tv),
      player: player,
      playerName: player,
      playerSeat: seat,
      tw: seat,
      decisionType: decisionType,
      handBeforeDraw: snapshot.handBeforeDraw.slice(),
      handBeforeMeld: null,
      draw: null,
      actualDiscard: null,
      doraMarker: snapshot.doraMarker,
      models: [],
      probabilities: {},
      reach: [],
      callTile: null,
      callOptions: [],
      callActionOptions: [],
      callProbabilities: null,
      callActionProbabilities: null,
      callRecommended: null,
      callRecommendedActions: null,
      actualCallAction: null,
      melds: snapshot.melds.map(cloneMeld),
      immediateCallDiscard: false,
      immediateCallPreviousMeldCount: null,
      handMaskMode: null,
      comments: [],
      image: null,
      images: null,
      imageOff: null,
      imageOpen: null,
      needsScreenshot: true,
      reached: snapshot.reached,
      actualReach: false,
      ts: ts,
      tv: tv,
      sourceReportId: reportId
    };
  }

  function discardCandidate(report, spec, entries, action, message, sourceTv) {
    var seat = spec.tw;
    var candidateTv = asInteger(sourceTv);
    if (candidateTv == null || candidateTv < 0) candidateTv = spec.tv;
    var rawDiscard = message.real_dahai;
    if (rawDiscard == null || rawDiscard === "?" || tileToAppCode(rawDiscard) == null) {
      return null;
    }

    var predictionRows = discardRowsV349(action);
    var predictions = message.pred_dahai;
    if (!Array.isArray(predictionRows) || !Array.isArray(predictions)) return null;

    var sourceType = message.type;
    var isCallDiscard = Boolean(NAGA_CALL_TYPES[sourceType]);
    var snapshotTv = isCallDiscard
      ? sourceTv + 1
      : sourceTv;
    var preCallSnapshot = isCallDiscard ? replayKyoku(entries, sourceTv, seat) : null;
    var snapshot = replayKyoku(entries, snapshotTv, seat);
    var count = modelCountFor(report, predictionRows, predictions);
    var actualIndex = tileIndex(rawDiscard);
    var observed = snapshot.handBeforeDraw.concat([message.pai, rawDiscard]).concat(predictions);
    var probabilities = probabilityMatrix(predictionRows, predictions, observed, count);
    var models = recommendationModels(report, predictions, predictionRows, actualIndex, count);
    // A dahai entry can be only the post-discard companion of the preceding
    // prediction-bearing tsumo entry. Keep every outward-facing coordinate
    // on the prediction-bearing, pre-discard event so capture and replay use
    // the same hand state as the candidate calculation.
    var candidate = commonCandidate(spec.reportId, seat, spec.ts, candidateTv, "discard", report, snapshot);
    candidate.handBeforeDraw = snapshot.handBeforeDraw.slice();
    candidate.handBeforeMeld = preCallSnapshot ? preCallSnapshot.handBeforeDraw.slice() : null;
    candidate.draw = message.type === "tsumo" ? tileToAppCode(message.pai) : null;
    candidate.actualDiscard = tileToAppCode(rawDiscard);
    candidate.actualDiscardNaga = rawDiscard;
    candidate.actualDiscardProbability = models.map(function (model) { return model.actualProbability; });
    candidate.actualDiscardProbabilityRaw = models.map(function (model) {
      var row = predictionRows[models.indexOf(model)];
      return Array.isArray(row) ? Number(row[actualIndex] || 0) : 0;
    });
    candidate.doraMarker = snapshot.doraMarker;
    candidate.models = models;
    candidate.probabilities = probabilities;
    var lossEvaluation = lossEvaluationV382(report, action, probabilities, observed, count);
    if (lossEvaluation) {
      candidate.adjustedProbabilities = lossEvaluation.probabilities;
      candidate.lossEvaluation = lossEvaluation.evaluation;
    }
    attachMiaiViewV390(candidate, action, report);
    candidate.reach = Array.isArray(action.reach)
      ? action.reach.slice()
      : Array.isArray(message.reach)
        ? message.reach.slice()
        : [];
    models.forEach(function (model, index) {
      var detail = discardDetailV349(action, index);
      if (!detail) return;
      if (candidate.reach[index] == null) candidate.reach[index] = detail[1].reduce(function (sum, value) { return sum + value; }, 0);
      model.decisionAction = ownTurnRecommendationV349(action, message, index);
      model.riichi = model.decisionAction === "reach";
    });
    candidate.actualReach = hasActualReachAfterPrediction(entries, candidateTv, seat);
    candidate.hasRiichiJudgment = candidate.reach.some(function (value) { return Number(value) > 0; })
      || candidate.actualReach;
    candidate.sourceTv = candidateTv;
    candidate.predictionType = sourceType;
    candidate.immediateCallDiscard = isCallDiscard;
    candidate.immediateCallPreviousMeldCount = isCallDiscard && preCallSnapshot
      ? preCallSnapshot.melds.length
      : null;
    candidate.handMaskMode = candidate.immediateCallDiscard ? "original-with-meld-overlay" : null;
    candidate.reached = Boolean(message.reached === true || action.reached === true || snapshot.reached);
    candidate.handValidation = validateDiscardHand(candidate);
    candidate.manualReviewRequired = candidate.handValidation.errors.slice();
    candidate.generationRuleVersion = "meld-replay-v237";
    return candidate;
  }

  function validateDiscardHand(question) {
    var errors = [];
    var hand = Array.isArray(question && question.handBeforeDraw) ? question.handBeforeDraw : [];
    var melds = Array.isArray(question && question.melds) ? question.melds : [];
    var draw = question && question.draw;
    var kanBeforeReplacementDraw = /^(daiminkan|minkan|ankan|kakan)$/.test(String(question && question.predictionType || "")) && !draw;
    var expected = (question && question.decisionType === "call" ? 13 + (draw ? 1 : 0) : kanBeforeReplacementDraw ? 13 : 14) - melds.length * 3;
    if (melds.length > 4 || hand.length + (draw ? 1 : 0) !== expected) errors.push("concealed-tile-count");
    var counts = {};
    var add = function (tile) {
      var index = tileIndex(tile);
      if (index == null) { errors.push("unknown-tile"); return; }
      counts[index] = (counts[index] || 0) + 1;
    };
    hand.forEach(add); if (draw) add(draw);
    melds.forEach(function (meld) {
      var tiles = meldDisplayTiles(meld);
      var expectedTiles = /kan$/.test(String(meld.type || "")) ? 4 : 3;
      if (tiles.length !== expectedTiles) errors.push("meld-tile-count");
      tiles.forEach(add);
    });
    if (Object.keys(counts).some(function (key) { return counts[key] > 4; })) errors.push("tile-more-than-four");
    if (question && question.actualDiscard && !hand.concat(draw ? [draw] : []).some(function (tile) { return sameTile(tile, question.actualDiscard); })) errors.push("discard-not-in-hand");
    return {valid: errors.length === 0, errors: Array.from(new Set(errors)), expectedConcealedTiles: expected};
  }

  // V390: Miai's own recommendation (E[V], each action's probability and pt
  // loss) is shown instead of a bar. It travels with the question as-is.
  function attachMiaiViewV390(candidate, action, report) {
    var view = action && action.miai_view;
    var index = report && report.miai && report.miai.index;
    if (!view || !Array.isArray(view.actions) || !Number.isInteger(index)) return;
    candidate.miai = { model: report.miai.model || "Miai C", index: index, ev: view.ev == null ? null : Number(view.ev), actions: JSON.parse(JSON.stringify(view.actions)) };
    // V406: this kyoku's tenhou-format log, so the answer screen can open it in Miai's own viewer.
    var kyoku = Array.isArray(report.custom_haihu) ? report.custom_haihu[candidate.ts] : null;
    if (typeof kyoku === "string" && kyoku.length < 20000) {
      candidate.miai.log = { kyoku: kyoku, seat: candidate.tw, hanchan: !(report.report_info && report.report_info.hanchan === false) };
    }
  }

  function callCandidate(report, spec, entries, action, message, huro, kan) {
    var snapshot = replayKyoku(entries, spec.tv, spec.tw);
    var rows = huroRows(huro);
    var kanRows = huroRows(kan);
    var count = modelCountFor(report, rows, kanRows);
    var codes = huroCodes(rows);
    var actual = inferActualCall(entries, spec.tv, spec.tw);
    var actionOptions = callActionOptions(rows, kanRows, count);
    var actionProbabilities = callActionProbabilityMap(actionOptions, count);
    var actionRecommendations = bestCallActions(actionOptions, count);
    if (kanRows.length) actionRecommendations = actionRecommendations.map(function (legacy, index) {
      var decision = ownTurnRecommendationV349(action, message, index);
      return decision ? (decision === "ankan" || decision === "kakan" ? "kan" : "pass") : legacy;
    });
    var hasCallAction = actionOptions.some(function (option) { return option.action === "call"; });
    var candidate = commonCandidate(spec.reportId, spec.tw, spec.ts, spec.tv, "call", report, snapshot);
    candidate.callTile = kanRows.length
      ? inferKanTile(entries, spec.tv, spec.tw, snapshot, message)
      : tileToAppCode(message.pai);
    candidate.draw = kanRows.length && message.type === "tsumo" ? tileToAppCode(message.pai) : null;
    // V393: a discard that ended the kyoku (another player's ron, or an abortive
    // draw) left no chance to call, so it is not a real call decision.
    candidate.discardEndedKyoku = message.type === "dahai" && !entries.slice(spec.tv + 1).some(getMessage);
    candidate.actualCall = actual.called;
    candidate.actualCallCode = actual.code;
    candidate.actualCallType = actual.type;
    candidate.actualCallAction = actual.called ? callActionForCode(actual.code) : "pass";
    candidate.actualDecision = actual.code;
    candidate.callOptions = rawCallOptions(rows, kanRows, count);
    candidate.callRecommendedCodes = bestCallCodes(candidate.callOptions, count);
    if (!kanRows.length && candidate.callOptions.filter(function (option) { return option.code > 0 && option.code <= 5; }).length > 1) {
      candidate.callChoiceMode = "pattern-v346";
    }
    candidate.callActionOptions = actionOptions;
    candidate.callActionProbabilities = actionProbabilities;
    candidate.callProbabilities = {
      pass: actionProbabilities.pass.slice(),
      call: (hasCallAction ? actionProbabilities.call : actionProbabilities.kan).slice()
    };
    candidate.callRecommendedActions = actionRecommendations;
    candidate.callPredictionAvailable = Array.from({ length: count }, function (_, i) {
      return [rows[i], kanRows[i]].some(function (row) {
        return row && Object.values(row).some(function (value) { return Number.isFinite(Number(value)) && Number(value) > 0; });
      });
    });
    candidate.callRecommended = actionRecommendations.map(function (recommendation) { return recommendation !== "pass"; });
    candidate.actualCallProbability = Array.from({ length: count }, function (_unused, modelIndex) {
      var action = candidate.actualCallAction || "pass";
      return actionProbabilities[action]?.[modelIndex] ?? 0;
    });
    candidate.actualCallProbabilityRaw = Array.from({ length: count }, function (_unused, modelIndex) {
      return callActionValue(rows, kanRows, modelIndex, candidate.actualCallAction || "pass");
    });
    var names = modelNames(report);
    candidate.models = names.concat(Array.from({ length: Math.max(0, count - names.length) }, function (_unused, modelIndex) {
      return "モデル" + (names.length + modelIndex + 1);
    })).slice(0, count).map(function (name, modelIndex) {
      var bestAction = actionRecommendations[modelIndex] || "pass";
      var recommendationCode = bestAction === "pass" ? 0 : bestAction === "kan" ? 6 : (codes.find(function (code) { return code >= 1 && code <= 4; }) || 1);
      if (bestAction !== "pass") {
        var rawBest = candidate.callOptions.filter(function (option) { return callActionForCode(option.code) === bestAction; }).reduce(function (best, option) {
          return !best || Number(option.values[modelIndex] || 0) > Number(best.values[modelIndex] || 0) ? option : best;
        }, null);
        if (rawBest) recommendationCode = rawBest.code;
      }
      return {
        name: name,
        recommendation: bestAction === "pass" ? null : callActionLabel(bestAction),
        recommendationCode: recommendationCode,
        callAction: bestAction,
        label: callActionLabel(bestAction)
      };
    });
    attachMiaiViewV390(candidate, action, report);
    candidate.reached = Boolean(message.reached === true || action.reached === true || snapshot.reached);
    candidate.predictionType = kanRows.length ? "kan" : "call";
    candidate.handValidation = validateDiscardHand(candidate);
    candidate.manualReviewRequired = candidate.handValidation.errors.slice();
    candidate.generationRuleVersion = "meld-replay-v237";
    return candidate;
  }

  function kanCandidate(report, spec, entries, action, message) {
    return callCandidate(report, spec, entries, action, message, null, action.kan);
  }

  function sceneCandidate(report, spec) {
    var normalized;
    try {
      normalized = normalizeSpec(spec, report);
    } catch (_error) {
      return null;
    }
    if (!report || !Array.isArray(report.pred)
      || normalized.reportId == null
      || normalized.tw == null
      || normalized.ts == null
      || normalized.tv == null) {
      return null;
    }

    var entries = report.pred[normalized.ts];
    if (!Array.isArray(entries)) return null;
    var action = entries[normalized.tv];
    var message = getMessage(action);
    if (!message) return null;

    if (message.type === "dahai" && validSeat(message.actor) !== normalized.tw
      && action && action.huro && own(action.huro, String(normalized.tw))) {
      return callCandidate(report, normalized, entries, action, message, action.huro[String(normalized.tw)]);
    }

    // A previously authored discard exercise may deliberately ask for the
    // discard at a scene which ALSO offers kan. Preserve that explicit mode
    // when rebuilding; never invent a discard when real_dahai is unknown.
    var preserveDiscard = spec && (spec.decisionType === "discard" || spec.decisionType === "combined")
      && tileToAppCode(message.real_dahai) != null;
    if (action && Array.isArray(action.kan) && validSeat(message.actor) === normalized.tw && !preserveDiscard) {
      return kanCandidate(report, normalized, entries, action, message);
    }

    var sourceAction = action;
    var sourceMessage = message;
    var sourceTv = normalized.tv;
    var hasPrediction = discardRowsV349(sourceAction).length > 0
      && Array.isArray(sourceMessage.pred_dahai);

    if (!hasPrediction && message.type === "dahai") {
      var previousAction = entries[normalized.tv - 1];
      var previousMessage = getMessage(previousAction);
      if (previousMessage
        && validSeat(previousMessage.actor) === normalized.tw
        && discardRowsV349(previousAction).length > 0
        && Array.isArray(previousMessage.pred_dahai)) {
        sourceAction = previousAction;
        sourceMessage = previousMessage;
        sourceTv = normalized.tv - 1;
        hasPrediction = true;
      }
    }

    var discardTypes = {
      tsumo: true,
      chi: true,
      pon: true,
      daiminkan: true,
      dahai: true
    };
    if (!hasPrediction || !discardTypes[sourceMessage.type]
      || validSeat(sourceMessage.actor) !== normalized.tw) {
      return null;
    }
    return discardCandidate(report, normalized, entries, sourceAction, sourceMessage, sourceTv);
  }

  var EXTRACTION_DECISIONS = {
    all: true,
    discard: true,
    call: true,
    reach: true
  };

  var EXTRACTION_MODEL_MODES = {
    any: true,
    all: true
  };

  function normalizeExtractionOptions(options) {
    var settings = options || {};
    // Explicit numeric thresholds remain supported for older Node/Bot callers.
    var detectionLevel = settings.detectionLevel == null ? null : String(settings.detectionLevel);
    if (detectionLevel != null && ["all", "many", "normal", "few", "unanimous"].indexOf(detectionLevel) < 0 && !LOSS_LINE_LEVELS_V404[detectionLevel]) {
      throw new TypeError("detectionLevel must be all, many, normal, few, unanimous, line05, line1, line2, or line4");
    }
    var reportId = settings.reportId == null ? null : requireReportId(settings.reportId);
    var threshold = settings.thresholdPercent == null ? 5 : Number(settings.thresholdPercent);
    if (!Number.isFinite(threshold) || threshold < 0.1 || threshold > 50) {
      throw new RangeError("thresholdPercent must be between 0.1 and 50");
    }

    var decisionType = settings.decisionType == null ? "all" : String(settings.decisionType);
    if (!EXTRACTION_DECISIONS[decisionType]) {
      throw new TypeError("decisionType must be all, discard, call, or reach");
    }

    var modelMode = settings.modelMode == null ? "any" : String(settings.modelMode);
    if (!EXTRACTION_MODEL_MODES[modelMode]) {
      throw new TypeError("modelMode must be any or all");
    }

    var modelNames = Array.isArray(settings.modelNames)
      ? Array.from(new Set(settings.modelNames
        .map(function (name) { return String(name || "").trim(); })
        .filter(Boolean)))
      : [];

    var maxCandidates = settings.maxCandidates == null ? 100 : Number(settings.maxCandidates);
    if (!Number.isSafeInteger(maxCandidates) || maxCandidates < 1 || maxCandidates > 500) {
      throw new RangeError("maxCandidates must be an integer between 1 and 500");
    }

    // V403: the bad-move basis for the 多/並/少 levels: NAGA's loss basis by default, or the classic raw gap.
    var basis = settings.basis == null ? "loss" : String(settings.basis);
    if (basis !== "loss" && basis !== "raw") throw new TypeError("basis must be loss or raw");

    // V405: the AIs that judge 全AI不一致 and the loss steps; empty means every AI.
    var judgeModels = Array.isArray(settings.judgeModels)
      ? Array.from(new Set(settings.judgeModels.map(function (name) { return String(name || "").trim(); }).filter(Boolean)))
      : [];

    return {
      reportId: reportId,
      detectionLevel: detectionLevel,
      basis: basis,
      judgeModels: judgeModels,
      thresholdPercent: threshold,
      decisionType: decisionType,
      modelMode: modelMode,
      modelNames: modelNames,
      maxCandidates: maxCandidates
    };
  }

  function candidateMatchesDecision(candidate, decisionType) {
    if (decisionType === "all") return true;
    if (decisionType === "call") return candidate.decisionType === "call";
    if (candidate.decisionType !== "discard") return false;
    if (decisionType === "reach") return Boolean(candidate.hasRiichiJudgment);
    return !candidate.hasRiichiJudgment;
  }

  function candidateProbabilityValues(candidate) {
    return candidate.decisionType === "call"
      ? candidate.actualCallProbability
      : candidate.actualDiscardProbability;
  }

  // NAGA viewer 1.3 loss basis (default 指摘の基準): eval_real[model] is
  // [adj, geTop, conf, loss(, flag)] of the actual action. Level 3 is a
  // 損失悪手; otherwise the gap to the best loss-corrected choice gives
  // 2 (>= .5), 1 (>= .2) or 0. -1 means the same choice as the top one.
  // Returns null when the report or model has no loss evaluation.
  function lossDetectionLevelV383(report, entry, modelIndex) {
    var types = report && report.eval_info && report.eval_info.types || {};
    var type = types[modelIndex] || types[String(modelIndex)] || {};
    var rule = type.bad_rule || {};
    var lossGe = Number(rule.loss_ge), confGe = Number(rule.conf_ge);
    var real = entry && Array.isArray(entry.eval_real) ? entry.eval_real[modelIndex] : null;
    if (!Number.isFinite(lossGe) || !Number.isFinite(confGe) || !Array.isArray(real) || real.length < 4) return null;
    var adj = Number(real[0]) / 10000, geTop = Number(real[1]) / 10000, conf = Number(real[2]) / 10000, loss = Number(real[3]) / 10000;
    if (![adj, geTop, conf, loss].every(Number.isFinite)) return null;
    if (geTop >= 0.99995 && conf === 0) return -1;
    var flag = real.length > 4 && real[4] != null ? Boolean(real[4]) : null;
    if (flag != null ? flag : loss >= lossGe && conf >= confGe) return 3;
    var best = 0;
    var consider = function (value) { var number = Number(value) / 10000; if (Number.isFinite(number) && number > best) best = number; };
    (Array.isArray(entry.dahai_adj) && Array.isArray(entry.dahai_adj[modelIndex]) ? entry.dahai_adj[modelIndex] : []).forEach(function (row) {
      (Array.isArray(row) ? row : []).forEach(function (value) { if (value != null) consider(value); });
    });
    var own = Array.isArray(entry.own_eval) ? entry.own_eval[modelIndex] : null;
    if (own) {
      [own.hora, own.kyushu].forEach(function (values) { if (Array.isArray(values)) consider(values[0]); });
      ["ankan", "kakan"].forEach(function (kind) {
        Object.values(own[kind] || {}).forEach(function (values) { if (Array.isArray(values)) consider(values[0]); });
      });
    }
    var gap = Math.max(0, best - adj);
    return gap >= 0.5 ? 2 : gap >= 0.2 ? 1 : 0;
  }

  // V404: loss lines. Every AI that judged the discard (and has loss data)
  // must put the actual discard at or above its own bad-move line x the
  // multiplier: each NAGA type's loss_ge x pt_mult (0.6pt for ニシキ), and
  // 0.2pt for Miai C. Level 0 of this scale is "unanimous".
  var LOSS_LINE_LEVELS_V404 = { line05: 0.5, line1: 1, line2: 2, line4: 4 };
  var MIAI_LOSS_LINE_PT_V404 = 0.2;
  function lossLineLosses(candidate, judges) {
    var result = [];
    var judged = function (name) { return !Array.isArray(judges) || !judges.length || judges.indexOf(name) >= 0; };
    var tiles = candidate.lossEvaluation && candidate.lossEvaluation.tiles || {};
    var models = candidate.lossEvaluation && candidate.lossEvaluation.models || [];
    var actual = candidate.actualDiscard;
    candidate.models.forEach(function (model, index) {
      if (candidate.miai && index === candidate.miai.index) return;
      if (!judged(model.name)) return;
      var rule = models[index], entry = tiles[actual] && tiles[actual][index];
      // V410: a riichi decision is judged by the variant actually played (riichi or dama).
      if (entry && entry.variants) entry = entry.variants[candidate.actualReach ? "riichi" : "dama"] || entry;
      if (!rule || !entry || !Number.isFinite(Number(rule.lossPtThreshold)) || !Number.isFinite(Number(entry.lossPt))) return;
      result.push({ name: model.name, line: Number(rule.lossPtThreshold), loss: Number(entry.lossPt) });
    });
    if (candidate.miai && Array.isArray(candidate.miai.actions) && judged(candidate.miai.model || "Miai C")) {
      var actualIndex = tileIndex(candidate.actualDiscardNaga);
      var sameTile = candidate.miai.actions.filter(function (action) {
        return (action.type === "dahai" || action.type === "reach_dahai") && tileIndex(action.pai) === actualIndex && Number.isFinite(Number(action.loss));
      });
      var played = sameTile.filter(function (action) { return (action.type === "reach_dahai") === Boolean(candidate.actualReach); });
      var losses = (played.length ? played : sameTile).map(function (action) { return Number(action.loss); });
      if (losses.length) result.push({ name: candidate.miai.model || "Miai C", line: MIAI_LOSS_LINE_PT_V404, loss: Math.min.apply(null, losses) });
    }
    return result;
  }

  function matchesNagaDetection(report, candidate, modelIndex, level, basis, judges) {
    if (candidate.decisionType !== "discard" || candidate.reached) return false;
    if (LOSS_LINE_LEVELS_V404[level]) {
      if (!matchesNagaDetection(report, candidate, modelIndex, "unanimous", basis, judges)) return false;
      var judged = lossLineLosses(candidate, judges), times = LOSS_LINE_LEVELS_V404[level];
      return judged.length > 0 && judged.every(function (item) { return item.loss >= item.line * times - 1e-9; });
    }
    // V394: "unanimous" keeps a discard only when it differs from the first
    // choice of every model that has a recommendation (NAGA models and Miai C).
    if (level === "unanimous") {
      var message0 = getMessage(report.pred[candidate.ts][candidate.tv]);
      var predicted = message0 && Array.isArray(message0.pred_dahai) ? message0.pred_dahai : [];
      var rated = candidate.models.map(function (_model, index) { return index; }).filter(function (index) {
        if (Array.isArray(judges) && judges.length && judges.indexOf(candidate.models[index].name) < 0) return false;
        var decision = candidate.models[index].decisionAction;
        return tileIndex(predicted[index]) != null && (!decision || decision === "dahai" || decision === "reach");
      });
      return rated.length > 0 && rated.every(function (index) { return matchesNagaDetection(report, candidate, index, "all"); });
    }
    var decision = candidate.models[modelIndex] && candidate.models[modelIndex].decisionAction;
    if (decision && decision !== "dahai" && decision !== "reach") return false;
    var entry = report.pred[candidate.ts][candidate.tv];
    var message = getMessage(entry);
    var actualIndex = tileIndex(message && message.real_dahai);
    var recommendedIndex = tileIndex(message && Array.isArray(message.pred_dahai) ? message.pred_dahai[modelIndex] : null);
    if (actualIndex == null || recommendedIndex == null || actualIndex === recommendedIndex) return false;
    // V403: the loss basis decides when the model has a loss evaluation (default); "raw" keeps the classic gap.
    if (basis !== "raw") {
      var lossLevel = lossDetectionLevelV383(report, entry, modelIndex);
      if (lossLevel != null) return lossLevel >= ({ all: 0, many: 1, normal: 2, few: 3 })[level];
    }
    var row = discardRowsV349(entry)[modelIndex];
    if (!Array.isArray(row) || row[actualIndex] == null || row[recommendedIndex] == null) return false;
    var actual = Number(row[actualIndex]);
    var recommended = Number(row[recommendedIndex]);
    if (!Number.isFinite(actual) || !Number.isFinite(recommended)) return false;
    // NAGA viewer: all disagreements / difference >= .2 / >= .5 / actual < .05.
    // Compare original basis points to avoid percent rounding at the boundary.
    if (level === "all") return true;
    if (level === "few") return actual < 500;
    return Math.abs(recommended - actual) >= (level === "many" ? 2000 : 5000);
  }

  function decisionMismatchIndices(candidate, indices) {
    return indices.filter(function (i) {
      if (candidate.decisionType === "call") {
        if (!candidate.callPredictionAvailable[i]) return false;
        // Keep kan's existing binary decision rule. Huro uses NAGA's exact
        // kind comparison so two different chi shapes cannot count as a match.
        return candidate.predictionType === "call"
          ? candidate.callRecommendedCodes[i] !== candidate.actualCallCode
          : candidate.callRecommendedActions[i] !== candidate.actualCallAction;
      }
      var value = candidate.reach[i];
      var model = candidate.models[i];
      if (model && model.decisionAction && model.decisionAction !== "dahai" && model.decisionAction !== "reach") return false;
      var recommendedReach = model && typeof model.riichi === "boolean" ? model.riichi : Number(value) >= 5000;
      return candidate.hasRiichiJudgment && !candidate.reached && value != null && Number.isFinite(Number(value))
        && Boolean(candidate.actualReach) !== recommendedReach;
    });
  }

  function callJudgeMismatchV413(candidate, judges) {
    var indices = candidate.models.map(function (_model, index) { return index; }).filter(function (index) {
      return (!Array.isArray(judges) || !judges.length || judges.indexOf(candidate.models[index].name) >= 0) && candidate.callPredictionAvailable[index];
    });
    var missed = decisionMismatchIndices(candidate, indices);
    return indices.length && missed.length === indices.length ? missed : [];
  }

  // NAGA huro codes for a Miai action: 0 pass, 1-3 chi (called tile low/middle/high), 4 pon, 5 daiminkan.
  function miaiCallCodeV413(action) {
    if (action.type === "none") return 0;
    if (action.type === "pon") return 4;
    if (action.type === "daiminkan") return 5;
    if (action.type !== "chi") return null;
    var number = function (pai) { return parseInt(String(pai || ""), 10); };
    var called = number(action.pai), others = (action.consumed || []).map(number);
    return others.every(function (n) { return called < n; }) ? 1 : others.every(function (n) { return called > n; }) ? 3 : 2;
  }

  function miaiCallLossV413(candidate, judges) {
    var miai = candidate.miai;
    if (!miai || !Array.isArray(miai.actions)) return null;
    if (Array.isArray(judges) && judges.length && judges.indexOf(miai.model || "Miai C") < 0) return null;
    var played = miai.actions.filter(function (action) {
      if (!Number.isFinite(Number(action.loss))) return false;
      if (candidate.actualCallAction === "kan") return ["daiminkan", "ankan", "kakan"].indexOf(action.type) >= 0;
      return miaiCallCodeV413(action) === (candidate.actualCallAction === "pass" ? 0 : candidate.actualCallCode);
    });
    return played.length ? Math.min.apply(null, played.map(function (action) { return Number(action.loss); })) : null;
  }

  function extractBadMoves(report, seat, options) {
    var targetSeat = validSeat(seat);
    if (targetSeat == null) throw new RangeError("seat must be 0..3");
    var settings = normalizeExtractionOptions(options);
    if (!report || !Array.isArray(report.pred)) return [];

    var reportId = settings.reportId || report.reportId || report.report_id || report.id || report.haihu_id;
    if (!validReportId(String(reportId || ""))) reportId = "report";
    reportId = String(reportId);
    var results = [];
    var seen = {};
    var filteredCount = 0;

    for (var ts = 0; ts < report.pred.length; ts += 1) {
      var entries = report.pred[ts];
      if (!Array.isArray(entries)) continue;
      for (var tv = 0; tv < entries.length; tv += 1) {
        var candidate = sceneCandidate(report, {
          reportId: reportId,
          tw: targetSeat,
          ts: ts,
          tv: tv,
          canonicalSceneUrl: sceneUrl(reportId, targetSeat, ts, tv)
        });
        if (!candidate) continue;
        if (candidate.decisionType === "call" && candidate.discardEndedKyoku) continue;
        var sceneKey = reportId + "|" + targetSeat + "|" + ts + "|" + candidate.tv;
        if (seen[sceneKey]) continue;
        var analyzedModelNames = modelNames(report);
        var requestedModelIndices = settings.modelNames.length
          ? settings.modelNames.map(function (name) { return analyzedModelNames.indexOf(name); }).filter(function (modelIndex) { return modelIndex >= 0; })
          : [];
        var consideredModelIndices = settings.modelNames.length
          ? requestedModelIndices
          : candidate.models.map(function (_value, modelIndex) { return modelIndex; });
        var mismatchIndices = decisionMismatchIndices(candidate, consideredModelIndices);
        // V413: with the loss steps, a call is extracted only when every judging AI
        // ("判定に使うAI") recommends otherwise, instead of the one reference model.
        var callJudgedV413 = settings.basis !== "raw" && (settings.detectionLevel === "unanimous" || Boolean(LOSS_LINE_LEVELS_V404[settings.detectionLevel]));
        if (callJudgedV413 && candidate.decisionType === "call") mismatchIndices = callJudgeMismatchV413(candidate, settings.judgeModels);
        // A draw can offer both kan and riichi. If kan agrees, keep a riichi
        // disagreement at the same scene rather than letting kan mask it.
        if (!mismatchIndices.length && candidate.predictionType === "kan" && candidate.actualCallAction === "pass") {
          var alternate = sceneCandidate(report, {reportId:reportId,tw:targetSeat,ts:ts,tv:tv,decisionType:"combined"});
          if (alternate && alternate.decisionType === "discard") {
            var alternateMismatch = decisionMismatchIndices(alternate, consideredModelIndices);
            if (alternateMismatch.length || settings.detectionLevel) { candidate = alternate; mismatchIndices = alternateMismatch; }
          }
        }
        // V413: on the loss steps, Miai's loss for the call actually made (a judging Miai
        // only) must reach its 0.2pt line x the step, like discards. NAGA has no call loss.
        if (callJudgedV413 && candidate.decisionType === "call" && mismatchIndices.length && LOSS_LINE_LEVELS_V404[settings.detectionLevel]) {
          var callLoss = miaiCallLossV413(candidate, settings.judgeModels);
          if (callLoss != null && callLoss < MIAI_LOSS_LINE_PT_V404 * LOSS_LINE_LEVELS_V404[settings.detectionLevel] - 1e-9) mismatchIndices = [];
        }
        var probabilities = candidateProbabilityValues(candidate);
        var badModelIndices = Array.isArray(probabilities)
          ? consideredModelIndices.filter(function (modelIndex) {
            if (settings.detectionLevel) return matchesNagaDetection(report, candidate, modelIndex, settings.detectionLevel, settings.basis, settings.judgeModels);
            var value = probabilities[modelIndex];
            return Number.isFinite(Number(value)) && Number(value) <= settings.thresholdPercent;
          })
          : [];
        var bad = badModelIndices.length > 0
          && (settings.modelMode === "any" || badModelIndices.length === consideredModelIndices.length);
        // Decision disagreements are independent of all extraction filters.
        // Huro uses individual kinds; riichi keeps its >= 50% decision rule.
        var forced = mismatchIndices.length > 0;
        if (!forced && (!bad || !candidateMatchesDecision(candidate, settings.decisionType) || (!settings.detectionLevel && filteredCount >= settings.maxCandidates))) continue;
        if (candidate.decisionType === "discard"
          && (candidate.reached || candidate.actualDiscardNaga === "?")) {
          continue;
        }
        if (!forced) filteredCount += 1;
        candidate.decisionMismatchModels = mismatchIndices.map(function (i) { return candidate.models[i].name; });
        candidate.callPatternMismatchModels = candidate.predictionType === "call" && candidate.actualCallCode > 0
          ? mismatchIndices.filter(function (i) { return candidate.callRecommendedCodes[i] > 0; }).map(function (i) { return candidate.models[i].name; })
          : [];
        candidate.isBadMove = true;
        candidate.detectionLevel = settings.detectionLevel;
        candidate.detectionBasis = settings.basis;
        candidate.badMoveThresholdPercent = settings.thresholdPercent;
        candidate.badMoveModelMode = settings.modelMode;
        candidate.badMoveSelectedModels = consideredModelIndices.map(function (modelIndex) {
          return analyzedModelNames[modelIndex];
        }).filter(Boolean);
        candidate.badMoveModels = badModelIndices.map(function (modelIndex) {
          return candidate.models[modelIndex] && candidate.models[modelIndex].name;
        }).filter(Boolean);
        seen[sceneKey] = true;
        results.push(candidate);
      }
    }
    return results;
  }

  var api = {
    parseNagaUrl: parseNagaUrl,
    tileToAppCode: tileToAppCode,
    nagaTileToAppCode: tileToAppCode,
    convertTile: tileToAppCode,
    tileIndex: tileIndex,
    nagaTileIndex: tileIndex,
    tileToNagaIndex: tileIndex,
    displayConcealedHand: displayConcealedHand,
    displayConcealedHandSlots: displayConcealedHandSlots,
    immediateCallPreviousMeldCount: immediateCallPreviousMeldCount,
    validateDiscardHand: validateDiscardHand,
    meldDisplayTiles: meldDisplayTiles,
    modelNames: modelNames,
    getModelNames: modelNames,
    replayKyoku: replayKyoku,
    sceneCandidate: sceneCandidate,
    normalizeExtractionOptions: normalizeExtractionOptions,
    extractBadMoves: extractBadMoves,
    lossEvaluation: lossEvaluationV382,
    lossDetectionLevel: lossDetectionLevelV383,
    lossLineLosses: lossLineLosses,
    LOSS_LINE_LEVELS: LOSS_LINE_LEVELS_V404,
    MIAI_LOSS_LINE_PT: MIAI_LOSS_LINE_PT_V404
  };

  root.NagaGeneratorV44 = api;
})(globalThis);
