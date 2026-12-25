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
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffd]/g, '\ufffd') // unreadable glyphs from some PDFs: one marker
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

// Marks that show the right choice in the paper itself: "* ข. …", "ข. … ✓", "(ถูก)", "[x]".
const MARK_HEAD = /^\s*(?:\*+|[✓✔√☑■●]|\[\s*[xX✓✔]\s*\])\s*/;
const MARK_TAIL = /\s*(?:\*+|[✓✔√☑]|\((?:ถูก|ตอบ|เฉลย|correct|answer)\)|\[\s*[xX✓✔]\s*\]|<-+|←+)\s*$/i;
// One answer for the current question: "เฉลย ข" / "ตอบ: ค" / "คำตอบที่ถูก (ง)" / "Answer: b"
const ONE_ANS = /^(?:เฉลย|ตอบ|คำตอบ(?:ที่ถูก(?:ต้อง)?)?|answer|ans)\s*[:：.\-=]?\s*(?:ข้อ\s*)?\(?\s*([ก-ฉ]|[a-fA-F])\s*[.)]?\s*(?:$|\s)/i;
// A written answer / marking guide for an essay question: "แนวคำตอบ: …", "เฉลย: …"
const GUIDE = /^(?:แนว(?:ทาง)?(?:การ)?คำตอบ|แนวการตอบ|เกณฑ์(?:การ)?ให้คะแนน|เฉลย|คำตอบ)\s*[:：]\s*(.+)$/;

/** Which style sets one choice apart from the rest (highlight, red, underline, bold), or -1. */
function styledAnswer(styles) {
  const n = styles.filter((x) => x !== null).length;
  if (n < 2) return null;
  for (const f of ['h', 'r', 'u', 'b']) {
    const hit = styles.map((x, i) => (x && x.includes(f) ? i : -1)).filter((i) => i >= 0);
    if (hit.length === 1) return { i: hit[0], f };
  }
  return null;
}
// The style most of a stretch of text has: flags held by over half of its non-space characters.
function styleOf(st, from, to, text) {
  const cnt = {}; let total = 0;
  for (let i = from; i < to; i++) {
    if (!text[i] || /\s/.test(text[i])) continue;
    total++;
    for (const f of st?.[i] || '') if (f !== '-') cnt[f] = (cnt[f] || 0) + 1;
  }
  if (!total) return '';
  return Object.keys(cnt).filter((f) => cnt[f] > total / 2).join('');
}

// จับคู่: "ปรอท = วัดอุณหภูมิ", "ก. ปรอท → วัดอุณหภูมิ", "1) A ↔ B"
const PAIR = /^(?:\(?\s*(?:[ก-ฉ]|[a-fA-F]|\d{1,2})\s*[.)]\s*)?(.+?)\s*(?:=|→|->|↔|⟶|=>|⇒)\s*(.+)$/;
// ขีดเส้นใต้: a passage with words to pick in [brackets]
const HAS_SEL = /\[[^\[\]]+\]/;
// วาด / วงบนรูป
const DRAW_WORDS = /วาด|(?:^|[^ก-๙])วง(?!จร|ศ|เวียน|ล้อ|กลม)|วงกลม|ระบาย|ทำเครื่องหมาย(?:ลง)?บน|ชี้ตำแหน่ง|ลากเส้น|แรเงา|draw|circle|mark on/i;
/** "[ก่อน] [*หลัง*]" keeping the passage; a word bold / underlined / highlighted / starred inside the brackets is the right one. */
function markSel(line, st) {
  return line.replace(/\[([^\[\]]+)\]/g, (all, inner, at) => {
    let t = inner.trim();
    let ok = /^\*.*\*$/.test(t) || /^\*|\*$|[✓✔]/.test(t);
    t = t.replace(/^\*+|\*+$/g, '').replace(/[✓✔]/g, '').trim();
    if (!ok && st) { const sty = styleOf(st, at + 1, at + 1 + inner.length, line); ok = /[buhr]/.test(sty); }
    return ok ? `[*${t}*]` : `[${t}]`;
  });
}

export function parseExamText(raw) {
  return parseExamLines(String(raw || '').split(/\r?\n/).map((text) => ({ text })));
}

/**
 * lines: [{ text, st?, img? }] from a PDF / Word / pasted text (st = style flags per character, img = picture).
 * Returns questions with pictures (question picture and picture choices) and the answer when the paper shows it:
 * an answer key, "เฉลย ข" under a question, a mark beside a choice, or one choice styled differently.
 */
export function parseExamLines(input) {
  const questions = [];
  const key = {};
  let cur = null;
  let lastNo = 0;
  let inKey = false;
  let pendingImg = null; // a picture after the last choice: usually the next question's

  const join = (a, b) => (!a ? b : /[\u0e00-\u0e7f]$/.test(a) && /^[\u0e00-\u0e7f]/.test(b) ? a + b : `${a} ${b}`);
  const setChoice = (idx, txt, sty) => {
    let t = txt;
    let marked = false;
    if (MARK_HEAD.test(t)) { t = t.replace(MARK_HEAD, ''); marked = true; }
    if (MARK_TAIL.test(t)) { t = t.replace(MARK_TAIL, ''); marked = true; }
    cur.choices[idx] = t.trim();
    cur.styles[idx] = sty || '';
    if (marked) cur.marked = idx;
    cur._last = idx;
  };
  const appendText = (t, sty) => {
    if (!t || !cur) return;
    if (cur._last !== null && cur._last !== undefined) {
      let x = join(cur.choices[cur._last] || '', t);
      if (MARK_TAIL.test(x)) { x = x.replace(MARK_TAIL, ''); cur.marked = cur._last; }
      cur.choices[cur._last] = x.trim();
    } else cur.body = join(cur.body, t).trim();
  };
  // A line may hold several choices: "ก. แดง ข. เขียว ค. ฟ้า ง. ดำ"
  const pushChoiceRun = (line, st, base = 0, full = line) => {
    const re = new RegExp(C_SPLIT.source, 'g');
    const cuts = [0];
    let m;
    while ((m = re.exec(line))) if (m.index > 0) cuts.push(m.index);
    cuts.push(line.length);
    for (let k = 0; k < cuts.length - 1; k++) {
      const raw = line.slice(cuts[k], cuts[k + 1]);
      const part = raw.trim();
      const c = startsChoice(part);
      const lead = raw.length - raw.trimStart().length;
      if (c && cur) setChoice(c.idx, c.text, styleOf(st, base + cuts[k] + lead + (part.length - c.text.length), base + cuts[k + 1], full));
      else if (cur) appendText(part);
    }
  };
  const addImg = (img, toChoice) => {
    if (!img || !cur) return false;
    if (toChoice !== null && toChoice !== undefined) {
      if (!cur.cimg[toChoice]) { cur.cimg[toChoice] = img; return true; }
    }
    if (!cur.media) { cur.media = img; return true; }
    if (cur.mediaLead) {
      // the picture met before this question's number belonged to the question before it
      const prev = questions[questions.length - 2];
      if (prev && !prev.media) prev.media = cur.media; else if (prev) prev.extraImg = (prev.extraImg || 0) + 1;
      cur.media = img; cur.mediaLead = false; return true;
    }
    cur.extraImg = (cur.extraImg || 0) + 1;
    return true;
  };

  const flat = [];
  for (const ln of input) {
    if (!ln.row) { flat.push(ln); continue; }
    const cells = ln.row.map((c) => c.filter((x) => (x.text || '').trim() || x.img));
    const cellText = (c) => normalizeThai(c.map((x) => x.text || '').join(' ')).trim();
    const isHead = (t) => /^(?:ซ้าย|ขวา|ฝั่ง(?:ซ้าย|ขวา)|คอลัมน์\s*\S+|กลุ่ม\s*\S+|ข้อความ|คำ(?:ศัพท์)?|ความหมาย|ชื่อ|หน้าที่|ประเภท|รายการ|หัวข้อ|คำตอบ|คำถาม|ลำดับ|[AB]|[ก-ข])$/i.test(t);
    const styled = (c) => c.every((x) => (x.st || []).filter((f, i) => !/\s/.test(x.text[i] || ' ')).every((f) => /[bh]/.test(f || '')) && (x.st || []).length);
    const two = cells.length === 2 && cells.every((c) => c.length) && cells.every((c) => !startsChoice(cellText(c)) && !Q_RE.test(cellText(c)));
    if (two) {
      const [a, b] = cells.map(cellText);
      // a header row: header words, or a first row in bold / shaded
      if ((isHead(a) && isHead(b)) || (ln.first && (isHead(a) || isHead(b) || cells.every(styled)))) continue;
      flat.push({ pair: { l: a, li: cells[0].find((x) => x.img)?.img || null, r: b, ri: cells[1].find((x) => x.img)?.img || null } });
    } else for (const c of cells) flat.push(...c);
  }
  for (const ln of flat) {
    if (ln.pair) {
      if (cur) cur.pairs.push({ l: ln.pair.l, r: ln.pair.r, limg: ln.pair.li, rimg: ln.pair.ri });
      continue;
    }
    const text0 = normalizeThai(ln.text || '');
    const lead = text0.length - text0.trimStart().length;
    const line = text0.trim();
    const st = ln.st ? ln.st.slice(lead) : null;
    const img = ln.img || null;

    if (!line) {
      if (!img) continue;
      if (!cur) { pendingImg = img; continue; }
      // a picture alone: the empty choice just before it, the question while no choices yet, else the next question
      const empty = cur._last !== null && cur._last !== undefined && !cur.choices[cur._last] && !cur.cimg[cur._last];
      if (empty) addImg(img, cur._last);
      else if (cur._last === null || cur._last === undefined) addImg(img, null);
      else pendingImg = img;
      continue;
    }

    const kh = line.match(KEY_HEAD);
    if (kh) {
      const pairs = [...kh[1].matchAll(KEY_PAIR)];
      const one = line.match(ONE_ANS);
      const guide = line.match(GUIDE);
      if (pairs.length) { inKey = true; for (const m2 of pairs) key[Number(m2[1])] = letterIndex(m2[2]); continue; }
      if (one && cur && !inKey) { cur.ans = letterIndex(one[1]); continue; }
      if (guide && cur && !inKey && !cur.choices.some(Boolean)) { cur.guide = join(cur.guide || '', guide[1]); continue; }
      if (!kh[1].trim()) { inKey = true; continue; }
    }
    if (inKey) {
      const pairs = [...line.matchAll(KEY_PAIR)];
      if (pairs.length) { for (const m2 of pairs) key[Number(m2[1])] = letterIndex(m2[2]); continue; }
    }
    const one = !inKey && cur && line.match(ONE_ANS);
    if (one) { cur.ans = letterIndex(one[1]); continue; }
    const guide = !inKey && cur && line.match(GUIDE);
    if (guide) { cur.guide = join(cur.guide || '', guide[1]); continue; }

    const qm = line.match(Q_RE);
    const no = qm ? Number(qm[1] || qm[3]) : 0;
    // Accept a new number only when it continues the sequence (so "2.5 กิโลกรัม" inside a question is not a question).
    if (qm && !inKey && (questions.length === 0 ? no <= 5 : no === lastNo + 1)) {
      cur = { no, body: (qm[2] ?? qm[4] ?? '').trim(), choices: [], styles: [], cimg: [], _last: null, media: null, pairs: [], sel: '' };
      questions.push(cur);
      lastNo = no;
      if (pendingImg) { cur.media = pendingImg; cur.mediaLead = true; pendingImg = null; }
      if (HAS_SEL.test(cur.body)) { cur.sel = markSel(cur.body, st ? st.slice(line.length - cur.body.length) : null); cur.body = ''; if (img) addImg(img, null); continue; }
      // Choices that start on the question line: "1. สีของใบไม้ ก. แดง ข. เขียว"
      const at = cur.body.search(/\s(?=\(?\s*(?:ก|a|A)\s*[.)]\s)/);
      if (at > 0) {
        const rest = cur.body.slice(at + 1);
        cur.body = cur.body.slice(0, at).trim();
        pushChoiceRun(rest, st, line.length - rest.length, line);
      }
      if (img) addImg(img, cur._last);
      continue;
    }
    if (!cur) continue; // title, instructions before question 1
    if (pendingImg) { addImg(pendingImg, null); pendingImg = null; } // it was this question's after all
    if (HAS_SEL.test(line) && !startsChoice(line)) { cur.sel = join(cur.sel, markSel(line, st)); if (img) addImg(img, null); continue; }
    const pm = !/[?？]\s*$/.test(line) && line.match(PAIR);
    if (pm && pm[1].trim() && pm[2].trim()) {
      // "ก. ปรอท = วัดอุณหภูมิ" is kept as a choice too: it is a pair only if every choice turns out to be one
      const asChoice = startsChoice(line);
      cur.pairs.push({ l: pm[1].trim(), r: pm[2].trim(), img, choice: !!asChoice });
      if (!asChoice) continue;
    }
    const mh = line.match(MARK_HEAD);
    if (mh && startsChoice(line.slice(mh[0].length))) {
      // "✓ ค. …": the mark comes before the choice letter
      const rest = line.slice(mh[0].length);
      pushChoiceRun(rest, st, mh[0].length, line);
      const c = startsChoice(rest); if (c) cur.marked = c.idx;
    } else if (startsChoice(line)) pushChoiceRun(line, st, 0, line);
    else appendText(line);
    if (img) addImg(img, cur._last);
  }
  if (pendingImg && cur) addImg(pendingImg, null);

  return questions.map((q) => {
    const item = (t, img) => (img ? { t: t || '', img } : t || '');
    const choiceCount = q.choices.filter(Boolean).length;
    if (q.pairs.length >= 2 && q.pairs.filter((p) => p.choice).length === choiceCount) {
      return { no: q.no, qtype: 'match', body: q.body || 'จับคู่ให้ถูกต้อง', choices: [], choiceImgs: [], media: q.media || null,
        pairs: q.pairs.map((p) => ({ l: item(p.l, p.limg || p.img), r: item(p.r, p.rimg) })), correct_index: null, answerFrom: 'คู่ในไฟล์ (ระบบสลับฝั่งขวาตอนสอบ)', guideline: '', points: q.pairs.length, warn: null };
    }
    if (q.sel) {
      const segs = (q.sel.match(/\[[^\]]+\]/g) || []);
      const ok = segs.filter((x) => x.startsWith('[*')).length;
      return { no: q.no, qtype: 'select', body: q.body || 'ขีดเส้นใต้คำหรือข้อความที่ถูกต้อง', choices: [], choiceImgs: [], media: q.media || null, selText: q.sel,
        correct_index: null, answerFrom: ok ? 'คำที่ทำตัวหนา / ขีดเส้นใต้ / มี * ในวงเล็บ' : '', guideline: '', points: Math.max(1, ok),
        warn: ok ? null : 'ยังไม่ได้บอกคำที่ถูก ใส่ * ล้อมคำ เช่น [*ล้างมือ*]' };
    }
    // a lone pair line was ordinary text after all
    for (const p of q.pairs) if (!p.choice) q.body = join(q.body, `${p.l} = ${p.r}`);
    const n = Math.max(q.choices.length, q.cimg.length);
    const choices = Array.from({ length: n }, (_, i) => (q.choices[i] || '').trim());
    const filled = choices.filter((c, i) => c || q.cimg[i]);
    const isMc = filled.length >= 2;
    let ans = key[q.no], from = ans !== undefined ? 'เฉลยท้ายไฟล์' : '';
    if (ans === undefined && q.ans !== undefined) { ans = q.ans; from = 'เฉลยใต้ข้อ'; }
    if (ans === undefined && q.marked !== undefined) { ans = q.marked; from = 'เครื่องหมาย * / ✓ ที่ตัวเลือก'; }
    if (ans === undefined && isMc) {
      const sty = choices.map((c, i) => (c || q.cimg[i] ? q.styles[i] || '' : null));
      const s = styledAnswer(sty);
      if (s) { ans = s.i; from = { h: 'ตัวเลือกที่ไฮไลต์', r: 'ตัวเลือกตัวสีแดง', u: 'ตัวเลือกที่ขีดเส้นใต้', b: 'ตัวเลือกตัวหนา' }[s.f]; }
    }
    const broken = /\ufffd/.test(q.body + choices.join('') + (q.guide || ''));
    const clean = (t) => String(t || '').replace(/\ufffd/g, '');
    q.body = clean(q.body); q.guide = clean(q.guide);
    for (let i = 0; i < choices.length; i++) choices[i] = clean(choices[i]);
    const warn = broken ? 'ตัวอักษรบางตัวในไฟล์ PDF อ่านไม่ออก (มักเป็นสระ/วรรณยุกต์ซ้อน) ตรวจคำในข้อนี้อีกครั้ง หรือใช้ไฟล์ Word แทน'
      : filled.length !== choices.length ? 'ตัวเลือกขาดบางข้อ ตรวจสอบอีกครั้ง'
      : !q.body && !q.media ? 'ไม่พบข้อความคำถาม'
      : q.extraImg ? `มีรูปมากกว่า 1 รูป ใช้รูปแรก (${q.extraImg} รูปถูกข้าม)` : null;
    const draw = !isMc && q.media && DRAW_WORDS.test(q.body);
    return {
      no: q.no,
      qtype: isMc ? 'mc' : draw ? 'draw' : 'essay',
      body: q.body,
      choices: isMc ? choices : [],
      choiceImgs: isMc ? choices.map((_, i) => q.cimg[i] || null) : [],
      media: q.media || null,
      correct_index: isMc && ans !== undefined && ans >= 0 && ans < choices.length ? ans : null,
      answerFrom: isMc && ans !== undefined && ans >= 0 && ans < choices.length ? from : '',
      guideline: !isMc && q.guide ? q.guide : '',
      points: isMc ? 1 : 5,
      warn,
    };
  });
}
