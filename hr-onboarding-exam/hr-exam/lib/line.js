import crypto from 'crypto';
import { thDate, bkkToday } from './util';
import { stageName } from './stage';

const API = 'https://api.line.me/v2/bot';

export function lineConfigured() {
  return !!(process.env.LINE_CHANNEL_ACCESS_TOKEN && process.env.LINE_CHANNEL_SECRET);
}

export function verifySignature(rawBody, signature) {
  const secret = process.env.LINE_CHANNEL_SECRET;
  if (!secret || !signature) return false;
  const digest = crypto.createHmac('sha256', secret).update(rawBody).digest('base64');
  const a = Buffer.from(digest);
  const b = Buffer.from(signature);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function call(path, body, method = 'POST') {
  const token = process.env.LINE_CHANNEL_ACCESS_TOKEN;
  // Local testing only: print what would be sent instead of calling LINE.
  if (process.env.LINE_DRYRUN && process.env.NODE_ENV !== 'production') { console.log('LINE-DRYRUN', path, JSON.stringify(body)); return { ok: true, data: {} }; }
  if (!token) return { ok: false, error: 'ยังไม่ได้ตั้งค่า LINE_CHANNEL_ACCESS_TOKEN' };
  try {
    const res = await fetch(API + path, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    if (!res.ok) return { ok: false, error: `LINE ${res.status}: ${text.slice(0, 300)}` };
    return { ok: true, data: text ? JSON.parse(text) : null };
  } catch (e) {
    return { ok: false, error: 'LINE error: ' + e.message };
  }
}

export const push = (to, messages) => call('/message/push', { to, messages: [].concat(messages) });
export const reply = (replyToken, messages) => call('/message/reply', { replyToken, messages: [].concat(messages) });
/** Where LINE currently sends events (set in LINE Developers or by setWebhook). */
export const getWebhook = () => call('/channel/webhook/endpoint', null, 'GET');
export const setWebhook = (endpoint) => call('/channel/webhook/endpoint', { endpoint }, 'PUT');
export const testWebhook = () => call('/channel/webhook/test', {});
export const botInfo = () => call('/info', null, 'GET');

export async function getProfile(userId) {
  const r = await call('/profile/' + encodeURIComponent(userId), null, 'GET');
  return r.ok ? r.data : null;
}

export function text(t, quick) {
  const m = { type: 'text', text: t.slice(0, 4900) };
  if (quick?.length) {
    m.quickReply = {
      items: quick.map((label) => ({ type: 'action', action: { type: 'message', label, text: label } })),
    };
  }
  return m;
}

/** Flex bubble inviting the employee to take an exam */
export function examCard({ name, title, milestone, qCount, dueDate, url, reminder = false, timeLimit, attempt = 1, openTime = null, closeTime = null, startDate = null }) {
  const head = reminder ? '⏰ เตือน: ครบกำหนดทำแบบทดสอบวันนี้' : attempt > 1 ? `🔁 สอบซ่อม (ครั้งที่ ${attempt})` : '📝 ถึงเวลาทำแบบทดสอบแล้ว';
  const rows = [
    ['ผู้ทำ', name],
    ['ด่าน', stageName(milestone)],
    ['จำนวน', `${qCount} ข้อ`],
  ];
  if (timeLimit) rows.push(['เวลา', `${timeLimit} นาที`]);
  if (startDate && startDate > bkkToday()) rows.push(['เริ่มได้', `${thDate(startDate)}${openTime ? ` ${openTime} น.` : ''}`]);
  else if (openTime) rows.push(['เริ่มได้', `${openTime} น.`]);
  if (dueDate) rows.push(['ทำภายใน', (dueDate === bkkToday() ? `วันนี้ (${thDate(dueDate)})` : dueDate < bkkToday() ? `${thDate(dueDate)} (เลยกำหนดแล้ว)` : thDate(dueDate)) + (closeTime ? ` ${closeTime} น.` : '')]);
  return {
    type: 'flex',
    altText: `${head} - ${title}`,
    contents: {
      type: 'bubble',
      header: {
        type: 'box', layout: 'vertical', backgroundColor: '#1D4A2B', paddingAll: '16px',
        contents: [
          { type: 'text', text: head, color: '#DBB34B', size: 'sm', weight: 'bold', wrap: true },
          { type: 'text', text: title, color: '#FBF6E4', size: 'md', weight: 'bold', wrap: true, margin: 'sm' },
        ],
      },
      body: {
        type: 'box', layout: 'vertical', spacing: 'md', backgroundColor: '#FBF8EE', paddingAll: '18px',
        contents: rows.map(([k, v]) => ({
          type: 'box', layout: 'baseline', spacing: 'sm',
          contents: [
            { type: 'text', text: k, color: '#7A7A62', size: 'sm', flex: 2 },
            { type: 'text', text: String(v), size: 'sm', flex: 5, wrap: true, color: '#15281B' },
          ],
        })),
      },
      footer: {
        type: 'box', layout: 'vertical', backgroundColor: '#FBF8EE', paddingAll: '14px', paddingTop: '0px',
        contents: [{ type: 'button', style: 'primary', color: '#1D4A2B', action: { type: 'uri', label: 'เริ่มทำแบบทดสอบ', uri: url } }],
      },
    },
  };
}

/** The 6 buttons of the LINE OA menu, left→right, top→bottom; each sends this text to the bot. */
export const RICH_MENU_BUTTONS = ['กำหนดการสอบ', 'รายละเอียดการสอบ', 'ผลการประเมิน', 'คู่มือการสอบ', 'ประกาศจาก HR', 'ติดต่อ HR'];
const RICH_MENU_NAME = 'BEQ HR menu';

/** Create the rich menu from a 2500×1250 JPEG, make it the default for everyone, and remove older copies. */
export async function installRichMenu(jpegBytes) {
  const token = process.env.LINE_CHANNEL_ACCESS_TOKEN;
  if (!token) return { ok: false, error: 'ยังไม่ได้ตั้งค่า LINE_CHANNEL_ACCESS_TOKEN' };
  const W = 2500, H = 1250, cw = Math.floor(W / 3), ch = H / 2;
  const areas = RICH_MENU_BUTTONS.map((label, i) => ({
    bounds: { x: (i % 3) * cw, y: Math.floor(i / 3) * ch, width: i % 3 === 2 ? W - 2 * cw : cw, height: ch },
    action: { type: 'message', label, text: label },
  }));
  const made = await call('/richmenu', { size: { width: W, height: H }, selected: true, name: RICH_MENU_NAME, chatBarText: 'เมนู HR', areas });
  if (!made.ok) return made;
  const id = made.data.richMenuId;
  const up = await fetch(`https://api-data.line.me/v2/bot/richmenu/${id}/content`, {
    method: 'POST', headers: { 'Content-Type': 'image/jpeg', Authorization: `Bearer ${token}` }, body: jpegBytes,
  });
  if (!up.ok) { await call(`/richmenu/${id}`, null, 'DELETE'); return { ok: false, error: `อัปโหลดรูปเมนูไม่สำเร็จ (LINE ${up.status}: ${(await up.text()).slice(0, 200)})` }; }
  const def = await call(`/user/all/richmenu/${id}`, null, 'POST');
  if (!def.ok) return def;
  // Remove earlier copies of this menu so they don't pile up.
  const list = await call('/richmenu/list', null, 'GET');
  for (const m of list.ok ? list.data?.richmenus || [] : []) {
    if (m.name === RICH_MENU_NAME && m.richMenuId !== id) await call(`/richmenu/${m.richMenuId}`, null, 'DELETE');
  }
  return { ok: true, id };
}

/** This month's LINE message allowance and how much is used (only pushes count; replies are free). */
export async function messageQuota() {
  const [qt, used] = await Promise.all([call('/message/quota', null, 'GET'), call('/message/quota/consumption', null, 'GET')]);
  if (!qt.ok || !used.ok) return null;
  return { limit: qt.data?.type === 'limited' ? qt.data.value : null, used: used.data?.totalUsage ?? 0 };
}
