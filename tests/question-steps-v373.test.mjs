import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { cssSection } from "./helpers/app-css.mjs";

const html = fs.readFileSync("public/index.html", "utf8");
const source = name => {
  const start = html.indexOf(`function ${name}(`);
  const asyncStart = html.lastIndexOf("async ", start) === start - 6 ? start - 6 : start;
  let depth = 0, i = html.indexOf("{", start);
  for (; i < html.length; i++) { if (html[i] === "{") depth++; else if (html[i] === "}" && --depth === 0) break; }
  return html.slice(asyncStart, i + 1);
};

function harness({ values = [3, 5, 9], current = 5, allLoaded = true, session = null, filtered = null } = {}) {
  const select = {
    disabled: false, value: String(current),
    options: values.map(v => ({ value: String(v), textContent: `問題${v}` })),
  };
  const buttons = [-1, 1].map(step => ({ dataset: { questionStep: String(step) }, disabled: false, title: "", attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } }));
  const opened = [];
  let loads = 0, saves = 0;
  // Question i has key "q<i>"; every listed index is playable.
  const questionsV16 = Array.from({ length: 20 }, (_, i) => ({ key: `q${i}` }));
  const context = {
    document: { getElementById: () => select, querySelectorAll: () => buttons },
    currentQuestionIndexV16: current,
    questionsV16,
    sharedQuestionPagingV177: { allLoaded },
    sharedQuestionPagingIsCurrentV177: () => true,
    ensureSharedQuestionIndexAllV177: async () => { loads++; select.options.push({ value: "12", textContent: "問題12" }); context.sharedQuestionPagingV177.allLoaded = true; },
    openQuestionV16: async (index, options = {}) => { opened.push(options.preserveSession ? `${index}+session` : index); select.value = String(index); context.currentQuestionIndexV16 = index; return true; },
    activeSessionV44: () => session,
    menuFilterActiveV80: () => Boolean(filtered),
    menuFilteredQuestionsV80: () => (filtered || []).map(i => questionsV16[i]),
    isPlayableV16: () => true,
    questionKeyV16: question => question.key,
    questionIndexByKeyV44: key => Number(key.slice(1)),
    sessionQuestionIndexV167: key => Number(key.slice(1)),
    saveUserStateV16: () => { saves++; },
  };
  vm.runInNewContext(["questionStepSequenceV381", "questionStepTargetV373", "syncQuestionStepsV373", "stepQuestionV373"].map(source).join("\n") +
    "; this.api = { questionStepTargetV373, syncQuestionStepsV373, stepQuestionV373 };", context);
  return { ...context.api, select, buttons, opened, loads: () => loads, saves: () => saves };
}

test("V381 in a 苦手 session ‹ › move within the session queue and keep the session", async () => {
  const session = { mode: "weak", cursor: 1, questionKeys: ["q7", "q2", "q11"] };
  const h = harness({ values: [1, 2, 3, 7, 11], current: 2, session });
  h.syncQuestionStepsV373();
  assert.equal(h.buttons[0].attrs["aria-label"], "前の問題（問題7）");
  assert.equal(h.buttons[1].attrs["aria-label"], "次の問題（問題11）");
  await h.stepQuestionV373(1);
  assert.deepEqual(h.opened, ["11+session"], "not 問題3, the next number");
  assert.equal(session.cursor, 2, "次の問題へ continues from the question shown");
  assert.equal(h.buttons[1].disabled, true, "end of the session queue");
  await h.stepQuestionV373(-1);
  await h.stepQuestionV373(-1);
  assert.deepEqual(h.opened, ["11+session", "2+session", "7+session"]);
  assert.equal(session.cursor, 0);
  assert.equal(h.saves(), 3);
});

test("V381 with a filtered question list ‹ › stay inside the filter", async () => {
  const h = harness({ values: [1, 2, 3, 4, 5, 6], current: 4, filtered: [1, 4, 6] });
  await h.stepQuestionV373(1);
  await h.stepQuestionV373(-1);
  await h.stepQuestionV373(-1);
  assert.deepEqual(h.opened, [6, 4, 1]);
});

test("V373 ‹ › open the neighbouring question in picker order", async () => {
  const h = harness();
  h.syncQuestionStepsV373();
  assert.equal(h.buttons[0].attrs["aria-label"], "前の問題（問題3）");
  assert.equal(h.buttons[1].attrs["aria-label"], "次の問題（問題9）");
  await h.stepQuestionV373(1);
  assert.deepEqual(h.opened, [9]);
  assert.equal(h.buttons[1].disabled, true, "no next question at the end of a fully loaded book");
  await h.stepQuestionV373(-1);
  await h.stepQuestionV373(-1);
  assert.deepEqual(h.opened, [9, 5, 3]);
  assert.equal(h.buttons[0].disabled, true, "no previous question at the start");
  await h.stepQuestionV373(-1);
  assert.deepEqual(h.opened, [9, 5, 3], "nothing opens past the first question");
});

test("V373 next at the end of a partly loaded book loads the rest first", async () => {
  const h = harness({ current: 9, allLoaded: false });
  h.syncQuestionStepsV373();
  assert.equal(h.buttons[1].disabled, false, "more pages may hold the next question");
  await h.stepQuestionV373(1);
  assert.equal(h.loads(), 1);
  assert.deepEqual(h.opened, [12]);
});

test("V373 buttons sit on both sides of the question picker and stay readable", () => {
  assert.match(html, /<button class="question-step-v373" id="questionPrevV373" type="button" data-question-step="-1" aria-label="前の問題" title="前の問題">‹<\/button><span class="question-title-picker-v250"/);
  assert.match(html, /<select id="questionSelect" aria-label="問題を選ぶ"><\/select><\/span><button class="question-step-v373" id="questionNextV373" type="button" data-question-step="1"/);
  assert.match(html, /querySelectorAll\("\[data-question-step\]"\)\.forEach\(button => button\.addEventListener\("click"/);
  const css = cssSection("question-steps-v373");
  assert.match(css, /\.question-step-v373 \{[^}]*width: 40px;[^}]*height: 44px;/);
  assert.match(css, /html\[data-theme="light"\] \.question-step-v373/);
});

test("V374 after answering, short 前 / 次 buttons sit under 次の問題へ; the number is in their label", () => {
  assert.match(html, /<button class="next-button" id="nextQuestionBottomButton" type="button" hidden>次の問題へ<\/button>\s*<div class="answer-steps-v374" role="group" aria-label="前後の問題へ移動"><button class="answer-step-v374" type="button" data-question-step="-1">‹ 前<\/button><button class="answer-step-v374" type="button" data-question-step="1">次 ›<\/button><\/div>/);
  const h = harness();
  h.syncQuestionStepsV373();
  // V375: the visible text stays short so long numbers never get cut; the number is in the label.
  assert.equal(h.buttons[0].attrs["aria-label"], "前の問題（問題3）");
  assert.equal(h.buttons[1].attrs["aria-label"], "次の問題（問題9）");
  assert.doesNotMatch(html, /answer-step-v374"\)\) \{\s*button\.textContent/);
  const css = cssSection("answer-steps-v374");
  assert.match(css, /\.answer-steps-v374 \{ display: flex; gap: 8px; flex: 1 1 100%;/);
  assert.match(css, /\.answer-step-v374 \{[^}]*min-height: 44px;[^}]*font: 700 15px/);
  assert.match(css, /@media \(max-width: 800px\) \{\s*\.prev-float-v374:not\(\[hidden\]\) \{[^}]*position: fixed;[^}]*left: 14px;/);
});

test("V374 ← after answering opens the previous number; the floating ‹ forwards to the header button", () => {
  assert.match(html, /if \(event\.key === "ArrowLeft" && state\.revealed\) \{\s*event\.preventDefault\(\);\s*void stepQuestionV373\(-1\);/);
  const flow = fs.readFileSync("public/answer-flow-v368.js", "utf8");
  assert.match(flow, /prevFloating\.className = "prev-float-v374";/);
  assert.match(flow, /prevFloating\.addEventListener\("click", \(\) => prevSource\?\.click\(\)\);/);
  assert.match(flow, /prevFloating\.hidden = !show \|\| !prevSource \|\| prevSource\.disabled;/);
});
