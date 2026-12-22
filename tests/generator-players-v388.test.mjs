import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../public/index.html", import.meta.url), "utf8");

test("V388 entering a NAGA URL loads player names before extraction", () => {
  assert.match(html, /generatorUrlInput\?\.addEventListener\("input", \(\) => scheduleGeneratorPlayerLookupV388\(\)\)/);
  assert.match(html, /generatorUrlInput\?\.addEventListener\("change", \(\) => scheduleGeneratorPlayerLookupV388\(0\)\)/);
  assert.match(html, /restoreGeneratorFormDraftV157\(generatorFormDraftV157\);\n\s+if \(document\.getElementById\("generatorUrl"\)\?\.value\.trim\(\)\) scheduleGeneratorPlayerLookupV388\(0\);/);
  assert.match(html, /const seat = setGeneratorPlayersV46\(report, preferred\);/);
  assert.match(html, /const preferred = Number\.isInteger\(spec\.tw\) \? spec\.tw : Number\.isInteger\(current\) \? current : null;/);
  assert.match(html, /"対象プレイヤー（URL入力後に名前で選択）"/);
});

test("V388 the report is fetched once per report_id and reused by extraction", () => {
  assert.match(html, /if \(generatorReportCacheV388\?\.reportId === spec\.reportId\) return generatorReportCacheV388\.promise;/);
  assert.match(html, /const fetched = await fetchGeneratorReportV388\(spec, input, mode, preferredSeat\);/);
  assert.equal((html.match(/window\.NagaSupabase\.fetchNagaReport\(/g) || []).length, 1, "a single fetch path");
  assert.match(html, /promise\.catch\(\(\) => \{ if \(generatorReportCacheV388\?\.promise === promise\) generatorReportCacheV388 = null; \}\);/, "failures can be retried");
  assert.match(html, /if \(window\.NagaSupabase\?\.configured && !supabaseSessionV46\) return;/, "no lookup before login");
});
