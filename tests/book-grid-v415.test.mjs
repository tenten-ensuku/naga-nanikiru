import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const html = fs.readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
const css = fs.readFileSync(new URL("../public/app.css", import.meta.url), "utf8");
const section = css.slice(css.indexOf("/* ===== book-grid-v415"), css.indexOf("/* ===== design-v379"));

test("V415 question list shows the whole book as squares above the detailed list", () => {
  assert.match(html, /<div class="book-grid-v415" id="bookGridV415" hidden><\/div>\s*<div class="menu-list-header" id="menuListHeader"/);
  assert.match(html, /function renderBookGridV415\(entries\)/);
  assert.match(html, /data-book-list-mode-v415="\$\{mode\}"/);
  assert.match(html, /modeButton\("grid", "マス表示"\)\}\$\{modeButton\("list", "詳しく表示"\)/);
  assert.match(html, /解いた<\/p>/);
  // The squares cover the whole book, not the 1-100 page range.
  assert.match(html, /bookListModeV415 === "grid" && menuRangeV60 !== "all"[^\n]*menuRangeV60 = "all";/);
  assert.match(section, /grid-template-columns: repeat\(20, minmax\(0, 1fr\)\)/);
  assert.match(section, /@media \(max-width: 640px\)[^}]*\{[^}]*\}\s*\.book-grid-cells-v415 \{ grid-template-columns: repeat\(10, minmax\(0, 1fr\)\); \}/);
});

test("V415 detailed list shows only the latest result, with the number of times solved", () => {
  assert.match(html, /const scores = recentScoresV16\(question\)\.slice\(0, 1\);/);
  assert.match(html, /const history = Array\.from\(\{ length: 1 \}/);
  assert.match(html, /\}\)\.join\(""\) \+ \(timesV415 > 1 \? `<span class="book-list-times-v415"/);
  assert.match(html, /<span title="直近の採点結果。2回以上解いた問題は回数も表示">直近の成績<\/span>/);
});

test("V415 unseen comments get a red count on squares, rows and the comment button", () => {
  assert.match(html, /const COMMENT_SEEN_KEY_V415 = "minkiru:comment-seen-v415";/);
  // A question first seen on this device starts without a badge.
  assert.match(html, /if \(!Number\.isSafeInteger\(seen\) \|\| seen > count\) \{\s*bucket\[key\] = count;/);
  assert.match(html, /<b class="comment-unread-v415" id="commentUnreadV415" hidden><\/b>/);
  assert.match(html, /window\.MinkiruCommentUnreadV415\?\.sync\(\);/);
  assert.match(html, /if \(state\.revealed \|\| state\.commentPeekV414 \|\| !document\.getElementById\("commentsPanel"\)\?\.hidden\) window\.MinkiruCommentUnreadV415\?\.seen\(messages\.length\);/);
  // The global name must not collide with the badge element id (named window access).
  assert.doesNotMatch(html, /window\.commentUnreadV415/);
  assert.match(section, /\.comment-unread-v415 \{[^}]*background: #ff3b30;/);
  assert.match(section, /\.comment-unread-v415\.is-cell-v415 \{[^}]*border: 1\.5px solid #fff;/);
});

test("V415 question type moves out of the toolbar into the header line", () => {
  assert.match(html, /<p class="question-kind-v415" id="questionKindV415"><\/p>\s*<p class="question-created-v246"/);
  assert.equal((html.match(/renderQuestionKindV415\(question\);/g) || []).length, 2);
  assert.match(section, /html\[data-theme\] \.page:not\(\.menu-active\) #questionPageTitle #questionTitleTypeV250 \{ display: none; \}/);
});
