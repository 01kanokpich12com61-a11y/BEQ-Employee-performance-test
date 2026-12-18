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
export function examCard({ name, title, milestone, qCount, dueDate, url, reminder = false, timeLimit }) {
  const head = reminder ? '⏰ เตือนความจำ: แบบทดสอบใกล้ครบกำหนด' : '📝 ถึงเวลาทำแบบทดสอบแล้ว';
  const rows = [
    ['ผู้ทำ', name],
    ['ด่าน', stageName(milestone)],
    ['จำนวน', `${qCount} ข้อ`],
  ];
  if (timeLimit) rows.push(['เวลา', `${timeLimit} นาที`]);
  if (dueDate) rows.push(['ทำภายใน', dueDate === bkkToday() ? `วันนี้ (${thDate(dueDate)})` : dueDate < bkkToday() ? `${thDate(dueDate)} (เลยกำหนดแล้ว)` : thDate(dueDate)]);
  return {
    type: 'flex',
    altText: `${head} - ${title}`,
    contents: {
      type: 'bubble',
      header: {
        type: 'box', layout: 'vertical', backgroundColor: reminder ? '#B45309' : '#1E4FA3', paddingAll: '16px',
        contents: [
          { type: 'text', text: head, color: '#FFFFFF', size: 'sm', weight: 'bold', wrap: true },
          { type: 'text', text: title, color: '#FFFFFF', size: 'md', weight: 'bold', wrap: true, margin: 'sm' },
        ],
      },
      body: {
        type: 'box', layout: 'vertical', spacing: 'sm',
        contents: rows.map(([k, v]) => ({
          type: 'box', layout: 'baseline', spacing: 'sm',
          contents: [
            { type: 'text', text: k, color: '#6B7280', size: 'sm', flex: 2 },
            { type: 'text', text: String(v), size: 'sm', flex: 5, wrap: true, color: '#111827' },
          ],
        })),
      },
      footer: {
        type: 'box', layout: 'vertical',
        contents: [{ type: 'button', style: 'primary', color: '#1E4FA3', action: { type: 'uri', label: 'เริ่มทำแบบทดสอบ', uri: url } }],
      },
    },
  };
}
