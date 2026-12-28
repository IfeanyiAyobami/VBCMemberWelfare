// 4.22.0: leader language labels fall back to English and split for round tiles.
import assert from "node:assert/strict";
const { t, setLeaderLang, twoLines, LANGS } = await import("../src/lib/home-cell/leader-lang.ts");
assert.equal(t("Who came?"), "Who came?");
setLeaderLang("yo");
assert.equal(t("Who came?"), "Ta ló wá?");
assert.equal(t("Some new label"), "Some new label", "Unknown labels stay English");
setLeaderLang("pcm");
assert.equal(t("Everyone came"), "Everybody come");
setLeaderLang("en");
assert.deepEqual(twoLines("No meeting this week"), ["No meeting", "this week"]);
assert.deepEqual(twoLines("Save"), ["Save", ""]);
assert.deepEqual(LANGS.map((l) => l.id), ["en", "yo", "pcm"]);
console.log("PASS leader language: Yorùbá and Pidgin labels, English fallback, two-line tiles");
