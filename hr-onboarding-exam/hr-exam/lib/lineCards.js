// LINE Flex cards in the BEQ look (deep green header, gold accents, cream body) for the bot's menu replies.

export const C = {
  head: '#1D4A2B', gold: '#DBB34B', cream: '#FBF8EE', ink: '#15281B', muted: '#7A7A62',
  line: '#E3E0C8', green: '#2E6B3E', amber: '#A9852F', red: '#B4232F', glow: '#F4EBCB',
};

const t = (text, o = {}) => ({ type: 'text', text: String(text || ' ').slice(0, 1900), wrap: true, size: 'sm', color: C.ink, ...o });

/** A full card: header (small gold label + title), body rows, optional footer buttons. */
export function card({ kicker, title, sub, body, buttons = [], altText }) {
  return {
    type: 'flex',
    altText: (altText || `${kicker || ''} ${title || ''}`).trim().slice(0, 390) || 'ข้อความจากฝ่าย HR',
    contents: bubble({ kicker, title, sub, body, buttons }),
  };
}

export function bubble({ kicker, title, sub, body, buttons = [] }) {
  const b = {
    type: 'bubble', size: 'mega',
    header: {
      type: 'box', layout: 'vertical', backgroundColor: C.head, paddingAll: '18px', paddingBottom: '16px', spacing: 'xs',
      contents: [
        kicker && t(kicker, { color: C.gold, size: 'xs', weight: 'bold' }),
        t(title, { color: '#FBF6E4', size: 'lg', weight: 'bold' }),
        sub && t(sub, { color: '#C9D3C0', size: 'xs' }),
      ].filter(Boolean),
    },
    body: { type: 'box', layout: 'vertical', backgroundColor: C.cream, paddingAll: '18px', spacing: 'md', contents: body },
    styles: { footer: { backgroundColor: C.cream } },
  };
  if (buttons.length) {
    b.footer = {
      type: 'box', layout: 'vertical', spacing: 'sm', paddingAll: '14px', paddingTop: '0px', backgroundColor: C.cream,
      contents: buttons.map((x, i) => ({
        type: 'button', height: 'sm', style: i === 0 ? 'primary' : 'secondary', color: i === 0 ? C.head : '#ECE7D2',
        action: x.uri ? { type: 'uri', label: x.label, uri: x.uri } : { type: 'message', label: x.label, text: x.text || x.label },
      })),
    };
  }
  return b;
}

export const para = (text, o) => t(text, o);
export const sep = () => ({ type: 'separator', color: C.line });

/** One line of a list: a small mark, the name, and a detail on the right. */
export function item({ mark = '•', markColor = C.muted, name, detail, detailColor = C.muted, highlight = false }) {
  return {
    type: 'box', layout: 'horizontal', spacing: 'md', alignItems: 'center',
    ...(highlight ? { backgroundColor: C.glow, cornerRadius: '10px', paddingAll: '8px' } : { paddingStart: '8px', paddingEnd: '8px' }),
    contents: [
      t(mark, { flex: 0, color: markColor, weight: 'bold' }),
      t(name, { flex: 5, weight: highlight ? 'bold' : 'regular' }),
      t(detail, { flex: 6, align: 'end', color: detailColor, size: 'xs', weight: highlight ? 'bold' : 'regular' }),
    ],
  };
}

/** A label / value row (for exam facts). */
export function fact(label, value, opts = {}) {
  return {
    type: 'box', layout: 'horizontal', spacing: 'md',
    contents: [t(label, { flex: 3, color: C.muted }), t(value, { flex: 5, align: 'end', weight: 'bold', wrap: true, ...opts })],
  };
}

/** A numbered step with a gold number badge. */
export function step(n, text) {
  return {
    type: 'box', layout: 'horizontal', spacing: 'md', alignItems: 'flex-start',
    contents: [
      {
        type: 'box', layout: 'vertical', width: '22px', height: '22px', cornerRadius: '11px', backgroundColor: C.head, justifyContent: 'center', flex: 0,
        contents: [t(String(n), { color: C.gold, size: 'xxs', weight: 'bold', align: 'center' })],
      },
      t(text, { flex: 1 }),
    ],
  };
}
