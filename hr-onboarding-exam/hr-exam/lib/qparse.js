/**
 * Turn the text of an exam paper into questions.
 *
 * Understands numbered questions ("1.", "1)", "ข้อ 1", "ข้อที่ 1."), choices on their own lines or on one line
 * ("ก.", "(ก)", "ก)", "a.", "A)"), lines that wrap, and an optional answer key at the end ("เฉลย 1. ข 2. ค" or
 * "1-ข", "1 = ค"). A question with no choices becomes a written (essay) question.
 * Pure functions: used in the browser (pasted text) and on the server (PDF text).
 */

// Thai glyph variants some PDF writers emit in the Private Use Area (shifted tone marks, tail-less letters).
const PUA = {
  0xf700: 0x0e10, 0xf701: 0x0e34, 0xf702: 0x0e35, 0xf703: 0x0e36, 0xf704: 0x0e37, 0xf705: 0x0e48, 0xf706: 0x0e49,
  0xf707: 0x0e4a, 0xf708: 0x0e4b, 0xf709: 0x0e4c, 0xf70a: 0x0e48, 0xf70b: 0x0e49, 0xf70c: 0x0e4a, 0xf70d: 0x0e4b,
  0xf70e: 0x0e4c, 0xf70f: 0x0e0d, 0xf710: 0x0e31, 0xf711: 0x0e4d, 0xf712: 0x0e47, 0xf713: 0x0e48, 0xf714: 0x0e49,
  0xf715: 0x0e4a, 0xf716: 0x0e4b, 0xf717: 0x0e4c, 0xf718: 0x0e38, 0xf719: 0x0e39, 0xf71a: 0x0e3a,
};

export function normalizeThai(s) {
  return String(s || '')
    .replace(/[\uf700-\uf71a]/g, (c) => String.fromCharCode(PUA[c.charCodeAt(0)] || c.charCodeAt(0)))
    .replace(/\u0e4d([\u0e48-\u0e4b]?)\u0e32/g, '$1\u0e33') // nikhahit (+ tone) + sara aa -> (tone +) sara am
    .replace(/\u0e40\u0e40/g, '\u0e41') // two sara e -> sara ae
    .replace(/[\u200b\u00ad\ufeff]/g, '')
    .replace(/\u00a0/g, ' ')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+/g, ' ');
}

const TH = ['ก', 'ข', 'ค', 'ง', 'จ', 'ฉ'];
const EN = ['a', 'b', 'c', 'd', 'e', 'f'];
const letterIndex = (l) => {
  const x = String(l).toLowerCase();
  const i = TH.indexOf(x);
  return i >= 0 ? i : EN.indexOf(x);
};

const Q_RE = /^(?:ข้อ(?:ที่)?\s*)?(\d{1,3})\s*[.)\]:]\s*(.*)$|^ข้อ(?:ที่)?\s*(\d{1,3})\s+(.*)$/;
const C_RE = /^\(?\s*([ก-ฉ]|[a-fA-F])\s*[.)]\s*(.*)$/;
// A further choice on the same line: " ข. ..." / " (ค) ..." / " c) ..."
const C_SPLIT = /\s+(?=\(?\s*(?:[ข-ฉ]|[b-fB-F])\s*[.)]\s)/;
const KEY_HEAD = /^(?:เฉลย(?:ข้อสอบ)?|คำตอบ|answer\s*key|answers?)(?=\s|[:：]|$)\s*[:：]?\s*(.*)$/i;
const KEY_PAIR = /(\d{1,3})\s*[.)\-=:]?\s*\(?\s*([ก-ฉ]|[a-fA-F])\s*\)?(?![ก-๙a-zA-Z])/g;

function startsChoice(line) {
  const m = line.match(C_RE);
  if (!m) return null;
  // "ก." must be followed by text; "การ..." never matches because the letter needs "." or ")".
  return { idx: letterIndex(m[1]), text: m[2].trim() };
}

export function parseExamText(raw) {
  const text = normalizeThai(raw);
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const questions = [];
  const key = {};
  let cur = null;
  let lastNo = 0;
  let inKey = false;

  const pushChoiceRun = (line) => {
    // A line may hold several choices: "ก. แดง ข. เขียว ค. ฟ้า ง. ดำ"
    for (const part of line.split(C_SPLIT)) {
      const c = startsChoice(part.trim());
      if (c && cur) {
        cur.choices[c.idx] = c.text;
        cur._last = c.idx;
      } else if (cur) {
        appendText(part.trim());
      }
    }
  };
  // A wrapped Thai line continues the word without a space; other text gets one.
  const join = (a, b) => (!a ? b : /[\u0e00-\u0e7f]$/.test(a) && /^[\u0e00-\u0e7f]/.test(b) ? a + b : `${a} ${b}`);
  const appendText = (t) => {
    if (!t || !cur) return;
    if (cur._last !== undefined && cur._last !== null) cur.choices[cur._last] = join(cur.choices[cur._last] || '', t).trim();
    else cur.body = join(cur.body, t).trim();
  };

  for (const line of lines) {
    const kh = line.match(KEY_HEAD);
    if (kh) {
      inKey = true;
      for (const m of kh[1].matchAll(KEY_PAIR)) key[Number(m[1])] = letterIndex(m[2]);
      continue;
    }
    if (inKey) {
      const pairs = [...line.matchAll(KEY_PAIR)];
      if (pairs.length) { for (const m of pairs) key[Number(m[1])] = letterIndex(m[2]); continue; }
    }

    const qm = line.match(Q_RE);
    const no = qm ? Number(qm[1] || qm[3]) : 0;
    // Accept a new number only when it continues the sequence (so "2.5 กิโลกรัม" inside a question is not a question).
    if (qm && !inKey && (questions.length === 0 ? no <= 5 : no === lastNo + 1)) {
      cur = { no, body: (qm[2] ?? qm[4] ?? '').trim(), choices: [], _last: null };
      questions.push(cur);
      lastNo = no;
      // Choices that start on the question line: "1. สีของใบไม้ ก. แดง ข. เขียว"
      const split = cur.body.split(/\s+(?=\(?\s*(?:ก|a|A)\s*[.)]\s)/);
      if (split.length > 1) { cur.body = split[0].trim(); pushChoiceRun(split.slice(1).join(' ')); }
      continue;
    }
    if (!cur) continue; // title, instructions before question 1
    if (startsChoice(line)) pushChoiceRun(line);
    else appendText(line);
  }

  return questions.map((q) => {
    const choices = q.choices.map((c) => (c || '').trim());
    const filled = choices.filter(Boolean);
    const isMc = filled.length >= 2;
    const ans = key[q.no];
    return {
      no: q.no,
      qtype: isMc ? 'mc' : 'essay',
      body: q.body,
      choices: isMc ? choices : [],
      correct_index: isMc && ans !== undefined && ans >= 0 && ans < choices.length ? ans : null,
      points: isMc ? 1 : 5,
      // Choices with a gap (e.g. ก, ข, ง) are a sign the text came out wrong: flag for review.
      warn: filled.length !== choices.length ? 'ตัวเลือกขาดบางข้อ ตรวจสอบอีกครั้ง' : !q.body ? 'ไม่พบข้อความคำถาม' : null,
    };
  });
}
