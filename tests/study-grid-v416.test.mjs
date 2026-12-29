import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const html = fs.readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
const css = fs.readFileSync(new URL("../public/app.css", import.meta.url), "utf8");
const section = css.slice(css.indexOf("/* ===== study-grid-v416"), css.indexOf("/* ===== design-v379"));
const learningView = html.match(/function renderRecentHistoryViewV180\([\s\S]*?function renderTodayViewV159\(/)?.[0] || "";

test("V416 この本の学習 shows the squares and the book's stats instead of the recent history", () => {
  assert.match(learningView, /\$\{renderBookGridV415\(bookGridEntriesV416\(\)\)\}<details class="today-analysis-v416"><summary>この本の成績/);
  assert.match(learningView, /\$\{renderAnalysisViewV44\(\)\}<\/details>/);
  assert.doesNotMatch(learningView, /直近回答履歴/);
  assert.doesNotMatch(learningView, /data-menu-jump="my"/);
});

test("V416 問題一覧 and この本の成績 tabs are merged into 学習", () => {
  const book = html.slice(html.indexOf('id="bookContextV234"'), html.indexOf('<div class="menu-heading">'));
  assert.match(book, /<nav class="book-tabs-v234" aria-label="この本のメニュー" hidden>/);
  assert.deepEqual([...book.matchAll(/data-book-view="([^"]+)"/g)].map(m => m[1]), ["today"]);
  assert.doesNotMatch(html, /data-question-list>問題一覧<\/button>/);
  assert.match(html, /let questionOriginViewV234 = "today";/);
  // マス表示 opens 学習, 詳しく表示 opens the row list.
  assert.match(html, /if \(mode === "list"\) \{ menuFavoritesOnlyV137 = false; showMenuV16\("my"\); \}\s*else showMenuV16\("today"\);/);
  assert.match(html, /if \(menuViewV16 === "today" \|\| menuViewV16 === "analysis"\) \{/);
});

test("V416 an answered question shows the book's squares at the bottom", () => {
  assert.match(html, /<\/section>\n    <section class="question-grid-v416" id="questionGridV416" aria-label="この本の問題" hidden><\/section>/);
  assert.match(html, /const show = Boolean\(state\.revealed && sharedCollectionV46/);
  assert.equal((html.match(/renderQuestionGridV416\(\);\n/g) || []).length, 2);
  assert.match(html, /getElementById\("questionGridV416"\)\?\.addEventListener\("click"[\s\S]{0,160}openQuestionV16\(Number\(cell\.dataset\.questionIndex\)\)/);
  assert.match(section, /\.question-grid-v416 \{ order: 6; grid-column: 1 \/ -1;/);
  assert.match(section, /\.page\.menu-active > \.question-grid-v416 \{ display: none; \}/);
  // On PC the split layout is a grid; without an area the squares would land above the board.
  assert.match(section, /\.page\.desktop-split-layout:not\(\.menu-active\) > \.question-grid-v416 \{ grid-area: note;/);
});
