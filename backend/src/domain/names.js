/**
 * Deterministic Bangla/Banglish name matching (blueprint 9.3, check 1 & 2).
 * Normalise → Jaro–Winkler similarity within the active centre only → confident / ambiguous / none.
 */

const HONORIFICS = new Set(['আপা', 'খালা', 'ভাবি', 'বোন', 'মা', 'সাহেবা', 'apa', 'khala', 'bhabi', 'bon']);
const SURNAMES = new Set(['খাতুন', 'বেগম', 'আক্তার', 'আখতার', 'বানু', 'khatun', 'begum', 'akter', 'akhter', 'banu']);

export function isLatin(s) {
  return /[a-z]/i.test(s) && !/[\u0980-\u09FF]/.test(s);
}

/** Spelling-variant normalisation for Bangla script. */
export function normalizeBn(input) {
  let s = String(input || '').normalize('NFC').replace(/[\u200c\u200d]/g, '');
  s = s
    .replace(/ী/g, 'ি')
    .replace(/ূ/g, 'ু')
    .replace(/ণ/g, 'ন')
    .replace(/[ষশ]/g, 'স')
    .replace(/ঢ়/g, 'ড়')
    .replace(/ছ/g, 'স')
    .replace(/(^|\s)য/g, '$1জ')
    .replace(/[।,.!?;:"'()\-–—]/g, ' ');
  return s.replace(/\s+/g, ' ').trim();
}

export function normalizeLatin(input) {
  return String(input || '')
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .replace(/z/g, 'j')
    .replace(/ee/g, 'i')
    .replace(/oo/g, 'u')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeName(input) {
  const latin = isLatin(input);
  const norm = latin ? normalizeLatin(input) : normalizeBn(input);
  return norm
    .split(' ')
    .filter((w) => w && !HONORIFICS.has(w))
    .join(' ');
}

/** Search keys stored on the borrower row (`name_search_keys`). */
export function nameSearchKeys({ full_name_bn, full_name_en }) {
  const bn = normalizeName(full_name_bn);
  const en = normalizeName(full_name_en);
  const keys = new Set([bn, en]);
  const bnFirst = bn.split(' ').filter((w) => !SURNAMES.has(w));
  const enFirst = en.split(' ').filter((w) => !SURNAMES.has(w));
  if (bnFirst[0]) keys.add(bnFirst[0]);
  if (enFirst[0]) keys.add(enFirst[0]);
  return [...keys].filter(Boolean);
}

export function jaroWinkler(a, b) {
  if (a === b) return a.length ? 1 : 0;
  const s1 = [...a];
  const s2 = [...b];
  if (!s1.length || !s2.length) return 0;
  const range = Math.max(0, Math.floor(Math.max(s1.length, s2.length) / 2) - 1);
  const m1 = new Array(s1.length).fill(false);
  const m2 = new Array(s2.length).fill(false);
  let matches = 0;
  for (let i = 0; i < s1.length; i += 1) {
    const lo = Math.max(0, i - range);
    const hi = Math.min(i + range + 1, s2.length);
    for (let j = lo; j < hi; j += 1) {
      if (!m2[j] && s1[i] === s2[j]) {
        m1[i] = true;
        m2[j] = true;
        matches += 1;
        break;
      }
    }
  }
  if (!matches) return 0;
  let t = 0;
  let k = 0;
  for (let i = 0; i < s1.length; i += 1) {
    if (!m1[i]) continue;
    while (!m2[k]) k += 1;
    if (s1[i] !== s2[k]) t += 1;
    k += 1;
  }
  const jaro = (matches / s1.length + matches / s2.length + (matches - t / 2) / matches) / 3;
  let prefix = 0;
  for (let i = 0; i < Math.min(4, s1.length, s2.length) && s1[i] === s2[i]; i += 1) prefix += 1;
  return jaro + prefix * 0.1 * (1 - jaro);
}

export const MATCH_THRESHOLDS = { confident: 0.88, ambiguous: 0.8, floor: 0.7 };

function scoreBorrower(query, borrower) {
  const q = normalizeName(query);
  if (!q) return 0;
  const qFirst = q.split(' ').filter((w) => !SURNAMES.has(w))[0] ?? q;
  const keys = borrower.name_search_keys?.length ? borrower.name_search_keys : nameSearchKeys(borrower);
  // a first-name-only hit ranks just below an exact full-name hit when the officer said the surname too
  const firstWeight = qFirst === q ? 1 : 0.97;
  let best = 0;
  for (const key of keys) {
    best = Math.max(best, jaroWinkler(q, key), jaroWinkler(qFirst, key) * firstWeight);
  }
  return best;
}

/** Does the sentence name this borrower's guardian ("করিমের বউ রহিমা") or member number? */
export function mentionsGuardian(sentence, borrower) {
  const s = normalizeBn(sentence);
  const g = normalizeBn(borrower.guardian_name_bn || '');
  if (g && (s.includes(`${g}ের`) || s.includes(`${g}র`) || s.split(' ').includes(g))) return true;
  const gEn = normalizeLatin(borrower.guardian_name_en || '');
  if (gEn && normalizeLatin(sentence).split(' ').includes(gEn)) return true;
  return false;
}

/**
 * Match a spoken/typed name against ONE centre's borrowers.
 * Returns { match: 'confident'|'ambiguous'|'none', borrower?, candidates[], resolved_by? }.
 */
export function matchBorrower(query, borrowers, sentence = '') {
  const scored = borrowers
    .map((b) => ({ borrower: b, score: scoreBorrower(query, b) }))
    .filter((x) => x.score >= MATCH_THRESHOLDS.floor)
    .sort((a, b) => b.score - a.score);
  if (!scored.length) return { match: 'none', candidates: [] };
  const top = scored[0];
  const close = scored.filter((x) => x.score >= MATCH_THRESHOLDS.ambiguous);
  const exactUnique = top.score >= 0.995 && !(scored[1]?.score >= 0.995);
  if (exactUnique || (top.score >= MATCH_THRESHOLDS.confident && (close.length <= 1 || close[1].score < MATCH_THRESHOLDS.ambiguous))) {
    return { match: 'confident', borrower: top.borrower, score: top.score, candidates: [top] };
  }
  const pool = close.length ? close : scored.slice(0, 3);
  if (sentence && pool.length > 1) {
    const byGuardian = pool.filter((x) => mentionsGuardian(sentence, x.borrower));
    if (byGuardian.length === 1) return { match: 'confident', borrower: byGuardian[0].borrower, score: byGuardian[0].score, candidates: pool, resolved_by: 'guardian_name' };
  }
  return { match: 'ambiguous', candidates: pool.slice(0, 5) };
}
