/*
 * v4.22 — Yorùbá and Nigerian Pidgin labels for the Cell Leader / Area Leader
 * app. DRAFT WORDING: a fluent speaker must check these before leaders are
 * told about the switch (see VBC_v4_22_0_RELIABILITY.md). Anything not listed
 * stays in English, so a missing word never breaks a screen.
 */
export type Lang = "en" | "yo" | "pcm";
export const LANGS: { id: Lang; name: string; native: string }[] = [
  { id: "en", name: "English", native: "English" },
  { id: "yo", name: "Yoruba", native: "Yorùbá" },
  { id: "pcm", name: "Pidgin", native: "Pidgin" },
];
const YO: Record<string, string> = {
  "This week": "Ọ̀sẹ̀ yìí",
  "My people": "Àwọn ènìyàn mi",
  Cells: "Àwọn sẹ́ẹ̀lì",
  History: "Ìtàn",
  "Who came?": "Ta ló wá?",
  "Add a visitor": "Fi àlejò kún",
  "Record money": "Kọ owó sílẹ̀",
  "Add photos": "Fi àwòrán kún",
  "Check & send": "Ṣàyẹ̀wò, fi ránṣẹ́",
  "No meeting this week": "Kò sí ìpàdé lọ́sẹ̀ yìí",
  "Add someone": "Fi ẹnìkan kún",
  "Record a week": "Kọ ọ̀sẹ̀ kan sílẹ̀",
  "Review reports": "Ṣàyẹ̀wò ìròyìn",
  "Area overview": "Àkópọ̀ agbègbè",
  "Monthly report": "Ìròyìn oṣù",
  "Everyone came": "Gbogbo ènìyàn wá",
  Came: "Wá",
  Absent: "Kò wá",
  Save: "Fi pamọ́",
  came: "wá",
  absent: "kò wá",
  "not marked": "a kò tíì sàmì sí",
  "Came · Absent · Not marked.": "Wá · Kò wá · A kò tíì sàmì sí.",
  Morning: "Ẹ káàárọ̀",
  Afternoon: "Ẹ káàsán",
  Evening: "Ẹ kúùrọ̀lẹ́",
  "Stuck?": "Ṣé o nílò ìrànlọ́wọ́?",
  "Call your Coordinator": "Pe Olùṣètò rẹ",
  "Call my Coordinator": "Pe Olùṣètò mi",
  "How to use this app": "Bí a ṣe ń lo app yìí",
  "Change my PIN": "Yí PIN mi padà",
  "People to check on": "Àwọn tí a ó bẹ̀wò",
  "Cell money": "Owó sẹ́ẹ̀lì",
  "Reports waiting for you": "Ìròyìn tó ń dúró dè ọ́",
  "Service attendance": "Ìwọlé ìsìn",
  "Monthly area report": "Ìròyìn oṣù agbègbè",
  Language: "Èdè",
  "Send now": "Fi ránṣẹ́ báyìí",
  "Saved on this phone": "Ó wà lórí fóònù yìí",
  "Saved on this phone. It will send by itself when you're back online.":
    "Ó wà lórí fóònù yìí. Yóò fi ránṣẹ́ fúnra rẹ̀ nígbà tí íntánẹ́ẹ̀tì bá padà.",
};
const PCM: Record<string, string> = {
  "This week": "Dis week",
  "Who came?": "Who come?",
  "Add a visitor": "Add visitor",
  "Record money": "Write money",
  "Add photos": "Add picture",
  "Check & send": "Check am & send",
  "No meeting this week": "No meeting dis week",
  "Add someone": "Add person",
  "Record a week": "Record one week",
  "Review reports": "Check reports",
  "Area overview": "Area summary",
  "Everyone came": "Everybody come",
  Came: "Come",
  Absent: "No come",
  Save: "Save am",
  came: "come",
  absent: "no come",
  "not marked": "never mark",
  "Came · Absent · Not marked.": "Come · No come · Never mark.",
  Morning: "Morning o",
  Afternoon: "Afternoon o",
  Evening: "Evening o",
  "Stuck?": "You don hook?",
  "How to use this app": "How to use dis app",
  "People to check on": "People wey we go check",
  "Reports waiting for you": "Reports wey dey wait you",
  "Monthly area report": "Area report for di month",
  "Send now": "Send am now",
  "Saved on this phone": "E dey dis phone",
  "Saved on this phone. It will send by itself when you're back online.":
    "E dey dis phone. E go send by imself when network come back.",
};
let current: Lang = "en";
export function setLeaderLang(l: Lang) {
  current = l;
}
export function leaderLang(): Lang {
  return current;
}
export function t(s: string): string {
  if (current === "yo") return YO[s] ?? s;
  if (current === "pcm") return PCM[s] ?? s;
  return s;
}
export function loadLang(): Lang {
  try {
    const v = localStorage.getItem("vbc-leader-lang");
    return v === "yo" || v === "pcm" ? v : "en";
  } catch {
    return "en";
  }
}
export function saveLang(l: Lang) {
  try {
    localStorage.setItem("vbc-leader-lang", l);
  } catch {
    /* stays for this visit only */
  }
}
/** Split a label over two lines near its middle, for the round action tiles. */
export function twoLines(s: string): [string, string] {
  const mid = s.length / 2;
  let best = -1;
  for (let i = 0; i < s.length; i++) if (s[i] === " " && (best < 0 || Math.abs(i - mid) < Math.abs(best - mid))) best = i;
  return best < 0 ? [s, ""] : [s.slice(0, best), s.slice(best + 1)];
}
