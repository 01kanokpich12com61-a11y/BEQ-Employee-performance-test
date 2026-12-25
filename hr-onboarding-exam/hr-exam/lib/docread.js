'use client';
// Read exam papers in the browser, keeping pictures and the formatting that often marks the answer.
// Every reader returns "lines" for parseExamLines (lib/qparse.js):
//   { text, st, img }  text: the line's text · st: one style letter-set per character (see below) · img: a picture
// Style flags per character: b = bold, u = underline, h = highlight / shading, r = red text, s = strike.
import { unzipSync, strFromU8 } from 'fflate';

const MAX_SIDE = 1100;

/** Any picture (Blob / bytes / data URL) → a JPEG/PNG data URL no larger than MAX_SIDE, so it fits the question size limit. */
export async function shrinkImage(src, mime = 'image/png') {
  const url = typeof src === 'string' ? src : URL.createObjectURL(src instanceof Blob ? src : new Blob([src], { type: mime }));
  try {
    const img = await new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = url; });
    const k = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const w = Math.max(1, Math.round(img.naturalWidth * k)), h = Math.max(1, Math.round(img.naturalHeight * k));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(img, 0, 0, w, h);
    let out = c.toDataURL('image/jpeg', 0.85);
    if (out.length > 1_500_000) out = c.toDataURL('image/jpeg', 0.6);
    return out;
  } catch { return null; } // a format the browser cannot show (EMF / WMF from old Word files)
  finally { if (typeof src !== 'string') URL.revokeObjectURL(url); }
}

const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', webp: 'image/webp', tif: 'image/tiff', tiff: 'image/tiff', svg: 'image/svg+xml' };
const xml = (u8) => new DOMParser().parseFromString(strFromU8(u8), 'application/xml');
const kids = (n, name) => [...(n?.childNodes || [])].filter((c) => c.nodeType === 1 && (!name || c.localName === name));
const first = (n, name) => kids(n, name)[0];
const attr = (n, name) => n?.getAttribute(name) ?? n?.getAttribute(name.split(':')[1]) ?? null;
// namespace-agnostic lookups: files use w:/xdr:/a: prefixes or a default namespace, depending on the program that wrote them
const all = (n, local) => [...(n?.getElementsByTagNameNS('*', local) || [])];
const R_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const rid = (n, local) => n?.getAttributeNS(R_NS, local) || n?.getAttribute(`r:${local}`) || null;
function relsOf(files, path) {
  const dir = path.slice(0, path.lastIndexOf('/') + 1);
  const rp = `${dir}_rels/${path.slice(dir.length)}.rels`;
  if (!files[rp]) return {};
  const out = {};
  for (const r of all(xml(files[rp]), 'Relationship')) {
    let t = r.getAttribute('Target') || '';
    if (r.getAttribute('TargetMode') !== 'External') t = resolve(dir, t);
    out[r.getAttribute('Id')] = t;
  }
  return out;
}
function resolve(dir, t) {
  if (t.startsWith('/')) return t.slice(1);
  const parts = (dir + t).split('/'); const out = [];
  for (const p of parts) { if (p === '..') out.pop(); else if (p !== '.') out.push(p); }
  return out.join('/');
}
async function mediaUrl(files, path) {
  const b = files[path]; if (!b) return null;
  const ext = path.split('.').pop().toLowerCase();
  if (!MIME[ext]) return null; // emf / wmf: not shown by browsers
  return shrinkImage(b, MIME[ext]);
}

// ---------------- Word (.docx) ----------------
const TH_LETTERS = 'กขคงจฉชซฌญฎฏฐฑฒณดตถทธนบปผฝพฟภมยรลวศษสหฬอฮ';
function numText(fmt, n) {
  switch (fmt) {
    case 'thaiLetters': return TH_LETTERS[(n - 1) % TH_LETTERS.length];
    case 'lowerLetter': return String.fromCharCode(96 + ((n - 1) % 26) + 1);
    case 'upperLetter': return String.fromCharCode(64 + ((n - 1) % 26) + 1);
    case 'thaiNumbers': return String(n).replace(/\d/g, (d) => '๐๑๒๓๔๕๖๗๘๙'[d]);
    case 'lowerRoman': return toRoman(n).toLowerCase();
    case 'upperRoman': return toRoman(n);
    case 'bullet': case 'none': return '';
    default: return String(n);
  }
}
function toRoman(n) { const m = [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']]; let s = ''; for (const [v, r] of m) while (n >= v) { s += r; n -= v; } return s; }

/** .docx → lines: paragraphs and table cells in order, Word's automatic numbering written out, pictures and styles kept. */
export async function readDocx(file) {
  const files = unzipSync(new Uint8Array(await file.arrayBuffer()));
  if (!files['word/document.xml']) throw new Error('ไฟล์ Word นี้เปิดไม่ได้ (ถ้าเป็น .doc แบบเก่า ให้บันทึกเป็น .docx ก่อน)');
  const rels = relsOf(files, 'word/document.xml');
  // numbering: numId → abstract levels { ilvl: { fmt, text, start } }
  const levels = {}, numToAbs = {};
  if (files['word/numbering.xml']) {
    const nx = xml(files['word/numbering.xml']);
    const abs = {};
    for (const a of all(nx, 'abstractNum')) {
      const lv = {};
      for (const l of kids(a, 'lvl')) lv[attr(l, 'w:ilvl')] = { fmt: attr(first(l, 'numFmt'), 'w:val') || 'decimal', text: attr(first(l, 'lvlText'), 'w:val') || '%1.', start: Number(attr(first(l, 'start'), 'w:val') || 1) };
      abs[attr(a, 'w:abstractNumId')] = lv;
    }
    for (const n of all(nx, 'num')) numToAbs[attr(n, 'w:numId')] = attr(first(n, 'abstractNumId'), 'w:val');
    for (const [id, a] of Object.entries(numToAbs)) levels[id] = abs[a] || {};
  }
  // paragraph styles that carry numbering (e.g. "List Number")
  const styleNum = {};
  if (files['word/styles.xml']) {
    for (const s of all(xml(files['word/styles.xml']), 'style')) {
      const np = all(s, 'numPr')[0];
      if (np) styleNum[attr(s, 'w:styleId')] = { id: attr(all(np, 'numId')[0], 'w:val'), lvl: attr(all(np, 'ilvl')[0], 'w:val') || '0' };
    }
  }
  const counters = {}; // abstract id → [n per level]
  const lines = [];

  async function para(p) {
    const ppr = first(p, 'pPr');
    let num = null;
    const np = ppr && first(ppr, 'numPr');
    if (np) num = { id: attr(first(np, 'numId'), 'w:val'), lvl: attr(first(np, 'ilvl'), 'w:val') || '0' };
    else { const ps = ppr && attr(first(ppr, 'pStyle'), 'w:val'); if (ps && styleNum[ps]) num = styleNum[ps]; }
    let text = '';
    const flags = [];
    const imgs = [];
    const pShade = ppr && first(ppr, 'shd') && !/^(auto|FFFFFF|ffffff)$/.test(attr(first(ppr, 'shd'), 'w:fill') || 'auto');
    const runs = [];
    const walk = (n) => { for (const c of kids(n)) { if (c.localName === 'r') runs.push(c); else if (['hyperlink', 'ins', 'smartTag', 'sdt', 'sdtContent', 'fldSimple'].includes(c.localName)) walk(c); } };
    walk(p);
    for (const r of runs) {
      const rpr = first(r, 'rPr');
      const on = (name) => { const e = rpr && first(rpr, name); return !!e && !/^(0|false|none)$/.test(attr(e, 'w:val') || 'true'); };
      const color = (rpr && attr(first(rpr, 'color'), 'w:val')) || '';
      const shd = rpr && first(rpr, 'shd');
      const flag = (on('b') ? 'b' : '') + (on('u') ? 'u' : '') + (on('highlight') || (shd && !/^(auto|FFFFFF|ffffff)$/.test(attr(shd, 'w:fill') || 'auto')) || pShade ? 'h' : '')
        + (/^(FF0000|C00000|E00000|FF3300|CC0000|ED1C24|EE0000)$/i.test(color) ? 'r' : '') + (on('strike') ? 's' : '');
      for (const c of kids(r)) {
        if (c.localName === 't') { const s = c.textContent || ''; text += s; for (let k = 0; k < s.length; k++) flags.push(flag || '-'); }
        else if (c.localName === 'tab') { text += ' '; flags.push('-'); }
        else if (c.localName === 'br' || c.localName === 'cr') { text += '\n'; flags.push('-'); }
        else if (c.localName === 'drawing' || c.localName === 'pict' || c.localName === 'object') {
          for (const b of [...all(c, 'blip'), ...all(c, 'imagedata')]) {
            const id = rid(b, 'embed') || rid(b, 'id');
            if (id && rels[id]) imgs.push(rels[id]);
          }
        }
      }
    }
    // automatic numbering ("1.", "ก.") is not in the text: write it out
    let prefix = '';
    if (num && num.id && num.id !== '0' && levels[num.id]) {
      const lv = levels[num.id][num.lvl] || { fmt: 'decimal', text: '%1.', start: 1 };
      const key = numToAbs[num.id] || num.id;
      const c = (counters[key] ||= []);
      const L = Number(num.lvl);
      c[L] = (c[L] ?? (lv.start - 1)) + 1;
      for (let k = L + 1; k < 10; k++) c[k] = undefined;
      if (lv.fmt !== 'bullet' && lv.fmt !== 'none') {
        prefix = lv.text.replace(/%(\d)/g, (_, d) => { const lvd = levels[num.id][Number(d) - 1] || lv; return numText(lvd.fmt, c[Number(d) - 1] ?? lvd.start); });
        if (prefix && !/\s$/.test(prefix)) prefix += ' ';
      }
    }
    const pics = [];
    for (const path of imgs) { const u = await mediaUrl(files, path); if (u) pics.push(u); else pics.push(null); }
    const parts = (prefix + text).split('\n');
    let off = -prefix.length;
    parts.forEach((t, i) => {
      const f = [];
      for (let k = 0; k < t.length; k++) f.push(off + k >= 0 ? flags[off + k] || '-' : '-');
      off += t.length + 1;
      lines.push({ text: t, st: f, img: i === parts.length - 1 ? pics.find(Boolean) || null : null, lostImg: i === parts.length - 1 && pics.some((x) => !x) });
      if (i === parts.length - 1) for (const extra of pics.filter(Boolean).slice(1)) lines.push({ text: '', st: [], img: extra });
    });
  }
  async function block(n) {
    for (const c of kids(n)) {
      if (c.localName === 'p') await para(c);
      else if (c.localName === 'tbl') {
        // each table row is kept together: two cells side by side may be a matching pair
        let firstRow = true;
        for (const tr of kids(c, 'tr')) {
          const cells = [];
          for (const tc of kids(tr, 'tc')) { const at = lines.length; await block(tc); cells.push(lines.splice(at)); }
          lines.push({ row: cells, first: firstRow });
          firstRow = false;
        }
      }
      else if (c.localName === 'sdt') await block(first(c, 'sdtContent'));
    }
  }
  const doc = xml(files['word/document.xml']);
  await block(all(doc, 'body')[0]);
  return lines;
}

// ---------------- PDF ----------------
let pdfjsP = null;
async function pdfjs() {
  if (!pdfjsP) pdfjsP = import('pdfjs-dist').then((m) => { m.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs'; return m; });
  return pdfjsP;
}
const mul = (m1, m2) => [m1[0] * m2[0] + m1[2] * m2[1], m1[1] * m2[0] + m1[3] * m2[1], m1[0] * m2[2] + m1[2] * m2[3], m1[1] * m2[2] + m1[3] * m2[3], m1[0] * m2[4] + m1[2] * m2[5] + m1[4], m1[1] * m2[4] + m1[3] * m2[5] + m1[5]];

/** PDF → lines rebuilt from text positions, with each picture cut out of the rendered page at its place. */
export async function readPdf(file) {
  const lib = await pdfjs();
  const pdf = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise;
  const out = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const ops = await page.getOperatorList(); // also loads the fonts, so their names (…-Bold) are known below
    const tc = await page.getTextContent();
    const fontName = (id) => { try { return page.commonObjs.has(id) ? page.commonObjs.get(id)?.name || '' : ''; } catch { return ''; } };
    const rows = [];
    for (const it of tc.items) {
      if (!it.str || !it.transform) continue;
      const [a, b, , , x, y] = it.transform;
      const size = Math.hypot(a, b) || 10;
      const fam = (tc.styles[it.fontName]?.fontFamily || '') + ' ' + fontName(it.fontName);
      const bold = /bold|black|heavy|semibold|demi/i.test(fam);
      let row = rows.find((r) => Math.abs(r.y - y) <= size * 0.45);
      if (!row) rows.push((row = { y, size, parts: [] }));
      row.parts.push({ x, w: it.width || 0, s: it.str, size, bold });
    }
    // pictures: follow the drawing operations to know where each image lands on the page
    const O = lib.OPS;
    const boxes = [];
    let m = [1, 0, 0, 1, 0, 0]; const stack = [];
    for (let i = 0; i < ops.fnArray.length; i++) {
      const fn = ops.fnArray[i], args = ops.argsArray[i];
      if (fn === O.save) stack.push(m);
      else if (fn === O.restore) m = stack.pop() || [1, 0, 0, 1, 0, 0];
      else if (fn === O.transform) m = mul(m, args);
      else if (fn === O.paintImageXObject || fn === O.paintInlineImageXObject || fn === O.paintImageXObjectRepeat || fn === O.paintImageMaskXObject) {
        const xs = [m[4], m[4] + m[0], m[4] + m[2], m[4] + m[0] + m[2]], ys = [m[5], m[5] + m[1], m[5] + m[3], m[5] + m[1] + m[3]];
        const bx = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
        if (bx.x1 - bx.x0 > 18 && bx.y1 - bx.y0 > 18) boxes.push(bx); // skip tiny bullets / lines
      }
    }
    let canvas = null, vp = null;
    if (boxes.length) {
      vp = page.getViewport({ scale: 2 });
      canvas = document.createElement('canvas'); canvas.width = Math.ceil(vp.width); canvas.height = Math.ceil(vp.height);
      await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
    }
    const items = rows.map((r) => {
      r.parts.sort((p1, p2) => p1.x - p2.x);
      let text = ''; const st = []; let end = null;
      for (const part of r.parts) {
        if (end !== null && part.x - end > part.size * 0.18 && !text.endsWith(' ') && !part.s.startsWith(' ')) { text += ' '; st.push('-'); }
        text += part.s; for (let k = 0; k < part.s.length; k++) st.push(part.bold ? 'b' : '-');
        end = part.x + part.w;
      }
      return { y: r.y, text: text.trim() ? text : '', st, x0: r.parts[0]?.x ?? 0, size: r.size };
    }).filter((r) => r.text.trim());
    for (const bx of boxes) {
      const [x0, y0] = vp.convertToViewportPoint(bx.x0, bx.y1), [x1, y1] = vp.convertToViewportPoint(bx.x1, bx.y0);
      const c = document.createElement('canvas'); const w = Math.max(1, Math.round(x1 - x0)), h = Math.max(1, Math.round(y1 - y0));
      c.width = w; c.height = h; c.getContext('2d').drawImage(canvas, Math.round(x0), Math.round(y0), w, h, 0, 0, w, h);
      const img = await shrinkImage(c.toDataURL('image/png'));
      if (!img) continue;
      // a picture beside a line of text (e.g. right of "ก.") belongs to that line; otherwise it is its own line
      const mid = (bx.y0 + bx.y1) / 2;
      const beside = items.find((r) => r.y >= bx.y0 - r.size * 0.3 && r.y <= bx.y1 + r.size * 0.3 && r.x0 < bx.x0 && !r.img && Math.abs(r.y - mid) < (bx.y1 - bx.y0) * 0.75);
      if (beside) beside.img = img; else items.push({ y: bx.y1, text: '', st: [], img });
    }
    items.sort((r1, r2) => r2.y - r1.y);
    for (const r of items) out.push({ text: r.text.trim(), st: r.st.slice(r.text.length - r.text.trimStart().length, r.text.trimEnd().length), img: r.img || null });
  }
  return out;
}

// ---------------- Excel pictures ----------------
/** Pictures placed on the first sheet of an .xlsx: [{ row, col, img }] (0-based sheet row / column of the top-left corner). */
export async function xlsxImages(file) {
  let files;
  try { files = unzipSync(new Uint8Array(await file.arrayBuffer())); } catch { return []; }
  if (!files['xl/workbook.xml']) return [];
  const wb = xml(files['xl/workbook.xml']);
  const sheet = all(wb, 'sheet')[0];
  const sheetPath = relsOf(files, 'xl/workbook.xml')[rid(sheet, 'id')];
  if (!sheetPath) return [];
  const srels = relsOf(files, sheetPath);
  const out = [];
  for (const dr of all(xml(files[sheetPath]), 'drawing')) {
    const dpath = srels[rid(dr, 'id')];
    if (!dpath || !files[dpath]) continue;
    const drels = relsOf(files, dpath);
    const d = xml(files[dpath]);
    for (const anc of [...all(d, 'twoCellAnchor'), ...all(d, 'oneCellAnchor')]) {
      const from = all(anc, 'from')[0];
      const blip = all(anc, 'blip')[0];
      if (!from || !blip) continue;
      const row = Number(all(from, 'row')[0]?.textContent || 0);
      const col = Number(all(from, 'col')[0]?.textContent || 0);
      const img = await mediaUrl(files, drels[rid(blip, 'embed')]);
      if (img) out.push({ row, col, img });
    }
  }
  return out;
}
