// matchday-rsvp: the invitation, the one page every guest sees. A gift box comes first: pulling its ribbon (a tap or a drag) opens it, the programme card rises out
// and grows into the cover. Then the programme scrolls: countdown, where and when, dress code, the reply ticket (reply.js) and a sign-off.
// Facts come from EVENT (config.js) and CALENDAR_EVENT (lib/calendar.ts); the look is programme.css (light or dark from the device setting). CSP-safe: no inline style
// attributes; the few live values (the ribbon pull, the opening clip) are set through the CSSOM and the Web Animations API.
import { EVENT } from './config.js';
import { h } from './ui.js';
import { createReply } from './reply.js';
import { buildIcs, CALENDAR_EVENT, ICS_FILE_NAME } from '../lib/calendar.ts';
import standLight from '../assets/stand-light.webp';
import standDark from '../assets/stand-dark.webp';
import shirtLight from '../assets/shirt-light.webp';
import shirtDark from '../assets/shirt-dark.webp';
import signingLight from '../assets/signing-light.webp';
import signingDark from '../assets/signing-dark.webp';
import waveLight from '../assets/wave-light.webp';
import waveDark from '../assets/wave-dark.webp';
import lightsLight from '../assets/floodlights-light.webp';
import lightsDark from '../assets/floodlights-dark.webp';

const NS = 'http://www.w3.org/2000/svg';
const svg = (tag, attrs = {}, ...kids) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); e.append(...kids); return e; };
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// One picture, light and dark files, chosen by the device setting. alt '' = decoration.
const pic = (light, dark, alt, cls, w, hgt) => h('picture', { class: cls },
  h('source', { srcset: dark, media: '(prefers-color-scheme: dark)' }),
  h('img', { src: light, alt, width: String(w), height: String(hgt), loading: 'lazy', decoding: 'async' }));

const label = (text) => h('span', { class: 'label', text });
const sectionHead = (no, kicker, title, id) => h('div', { class: 'sec-head' },
  h('div', { class: 'rule', 'aria-hidden': 'true' }), h('p', { class: 'label rv', text: `No. ${no} — ${kicker}` }), h('h2', { class: 'wipe', id, text: title }));

const ballIcon = () => svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' },
  svg('circle', { cx: '12', cy: '12', r: '10' }), svg('path', { class: 'fill', d: 'M12 7l4 3-1.5 4.5h-5L8 10z' }));
const calIcon = () => svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, svg('rect', { x: '3', y: '5', width: '18', height: '16', rx: '1' }), svg('path', { d: 'M16 3v4M8 3v4M3 10h18' }));
const chevron = () => svg('svg', { viewBox: '0 0 24 24', class: 'chev', 'aria-hidden': 'true' }, svg('path', { d: 'M7 10l5 5 5-5' }));

// "21 Dec 2026" from the ISO date, in English whatever the device locale.
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const [Y, M, D] = CALENDAR_EVENT.date.split('-').map(Number);
const SHORT_DATE = `${D} ${MONTHS[M - 1]} ${Y}`;
const WEEKDAY = EVENT.date.split(' ')[0];

// ---- the countdown: days, hours, minutes and seconds to kick-off, 17:30 SAST (UTC+2), as one absolute instant for every viewer ---
const [KICK_H, KICK_M] = EVENT.kickOff.split(':').map(Number);
export const KICK_OFF_MS = Date.UTC(Y, M - 1, D, KICK_H - 2, KICK_M);
function countdown() {
  const target = KICK_OFF_MS;
  const cells = ['Days', 'Hours', 'Mins', 'Secs'].map((name) => ({ n: h('span', { class: 'num' }), box: null, name }));
  for (const c of cells) c.box = h('div', { class: 'count' }, c.n, label(c.name));
  const pad = (n) => String(n).padStart(2, '0');
  const tick = () => {
    const s = Math.max(0, Math.floor((target - Date.now()) / 1000));
    const v = [String(Math.floor(s / 86400)), pad(Math.floor((s % 86400) / 3600)), pad(Math.floor((s % 3600) / 60)), pad(s % 60)];
    cells.forEach((c, i) => { if (c.n.textContent !== v[i]) c.n.textContent = v[i]; });
  };
  tick(); setInterval(tick, 1000);
  // The numbers change every second, so they are hidden from screen readers; the sentence says the same once.
  const days = Math.max(0, Math.ceil((target - Date.now()) / 86400000));
  return h('div', {}, h('p', { class: 'sr', text: `${days} ${days === 1 ? 'day' : 'days'} to go.` }), h('div', { class: 'counts', 'aria-hidden': 'true' }, ...cells.map((c) => c.box)));
}

// ---- "Save the date": the all-day .ics (event fields only, never guest data) --------------------------------------------
function saveTheDate() {
  const file = new File([buildIcs()], ICS_FILE_NAME, { type: 'text/calendar' });
  const a = h('a', { class: 'btn solid rv', href: URL.createObjectURL(file), download: ICS_FILE_NAME }, calIcon(), 'Save the date');
  // a fresh URL a moment after each download starts, so the old one is freed and a second tap still works
  a.addEventListener('click', () => { const used = a.href; setTimeout(() => { URL.revokeObjectURL(used); a.href = URL.createObjectURL(file); }, 1000); });
  return a;
}

// ---- the map: three "open in" links, and a click-to-load Google embed (nothing is requested from Google until "Show map" is tapped) -------------------
const pinIcon = () => svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, svg('path', { d: 'M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z' }), svg('circle', { cx: '12', cy: '10', r: '3' }));
function mapLinks() {
  const link = (text, href) => h('a', { class: 'btn ghost', href, target: '_blank', rel: 'noopener noreferrer', text });
  return h('div', { class: 'maplinks' }, link('Google Maps', EVENT.map.google), link('Apple Maps', EVENT.map.apple), link('Waze', EVENT.map.waze));
}
function mapCard() {
  const btn = h('button', { class: 'btn ghost', type: 'button', text: 'Show map' });
  const box = h('div', { class: 'mapbox', role: 'region', 'aria-label': 'Map of Corner Deck', tabindex: '-1' },
    h('div', { class: 'mapph' }, pinIcon(), h('p', { class: 'serif', text: EVENT.venue }), btn, h('p', { class: 'mapcap', text: 'Loads Google Maps.' })));
  btn.addEventListener('click', () => {
    const frame = h('iframe', { class: 'mapframe', title: `Map of ${EVENT.venue}`, loading: 'lazy', referrerpolicy: 'strict-origin-when-cross-origin', allowfullscreen: true, src: EVENT.map.embed });
    box.replaceChildren(frame);
    box.focus();   // the button is gone; keep focus on the region, so the next Tab enters the map
  });
  return box;
}

// ---- the gift box: tap, or drag the tag down, to pull the ribbon -------------------------------------------------------
function giftBox(onOpen) {
  const tail = svg('path', { class: 'tail', d: '' });
  const drag = h('div', { class: 'g-drag' }, h('div', { class: 'g-tag' }, h('i'), h('span', { text: 'Pull' })));
  const card = h('div', { class: 'g-card', 'aria-hidden': 'true' }, h('div', {}, label('Est. 1996'), h('em', { text: "You've been called up" }), h('b', { text: EVENT.title })));
  const bow = svg('svg', { class: 'g-bow', viewBox: '0 0 100 50', 'aria-hidden': 'true' },
    svg('path', { d: 'M50 40 C 30 8, 2 12, 8 32 C 12 46, 36 46, 50 40 Z' }), svg('path', { d: 'M50 40 C 70 8, 98 12, 92 32 C 88 46, 64 46, 50 40 Z' }),
    svg('path', { class: 'crease', d: 'M24 22 C 30 26, 38 32, 46 38' }), svg('path', { class: 'crease', d: 'M76 22 C 70 26, 62 32, 54 38' }), svg('rect', { x: '43', y: '33', width: '14', height: '13', rx: '3' }));
  const btn = h('button', { type: 'button', class: 'gift', 'aria-label': 'Pull the ribbon to open your invitation' },
    card, h('div', { class: 'g-body', 'aria-hidden': 'true' }), h('div', { class: 'g-band', 'aria-hidden': 'true' }),
    h('div', { class: 'g-lid', 'aria-hidden': 'true' }, h('div', { class: 'g-lid-band' })), bow,
    h('div', { class: 'g-pull', 'aria-hidden': 'true' }, svg('svg', { viewBox: '0 0 280 300' }, tail), drag));
  const el = h('div', { id: 'gate', class: 'gate' },
    h('div', { class: 'gate-copy' }, label('By private invitation'), h('p', { class: 'serif', text: "You've been called up" })),
    btn, h('p', { class: 'gate-copy hint', text: 'Pull the ribbon to open' }));

  let pull = 0, y0 = 0, dragging = false, moved = false, opened = false;
  const setPull = (p) => { pull = p; tail.setAttribute('d', `M146 90 C 196 86, 248 86, 252 104 C 255 122, 250 160, 250 ${230 + p}`); drag.style.transform = `translateY(${p}px)`; };
  setPull(0);
  const open = () => { if (opened) return; opened = true; setPull(0); onOpen(el, card); };
  btn.addEventListener('click', () => { if (moved) { moved = false; return; } open(); });
  btn.addEventListener('pointerdown', (e) => { if (opened) return; y0 = e.clientY; moved = false; dragging = true; drag.classList.add('dragging'); btn.setPointerCapture?.(e.pointerId); });
  btn.addEventListener('pointermove', (e) => { if (!dragging) return; const p = Math.max(0, Math.min(90, e.clientY - y0)); if (p > 4) moved = true; setPull(p); });
  const end = () => { if (!dragging) return; dragging = false; drag.classList.remove('dragging'); if (pull > 40) open(); else setPull(0); };
  btn.addEventListener('pointerup', end); btn.addEventListener('pointercancel', end);
  return { el };
}

// ---- the page ----------------------------------------------------------------------------------------------------------
export function createInvite() {
  const reply = createReply();
  const tagline = EVENT.tagline.replace(/\.\s+/, '.\n');   // "30 years in.\nStill playing to win."

  const bar = h('header', { class: 'bar' },
    h('div', { class: 'bar-row' }, label('Thirty'), h('span', { class: 'label gold', text: SHORT_DATE })),
    h('div', { class: 'track', 'aria-hidden': 'true' }, h('div', { class: 'ball' }, ballIcon())));

  const cover = h('section', { class: 'cover-wrap' }, h('div', { class: 'cover' },
    h('p', { class: 'kick intro d1' }, h('i', { 'aria-hidden': 'true' }), label("You've been called up"), h('i', { 'aria-hidden': 'true' })),
    h('h1', { class: 'intro d2', tabindex: '-1' }, h('span', { class: 'nm', text: 'Makes' }), ' ', h('span', { class: 'it', text: 'turns thirty' })),   // the space keeps the accessible name "Makes turns thirty"
    h('div', { class: 'hero intro d3' },
      h('div', { class: 'para', 'aria-hidden': 'true' }, h('span', { text: '30' })),
      h('div', { class: 'fixture' },
        h('div', {}, label(WEEKDAY), h('span', { class: 'v', text: SHORT_DATE })),
        h('div', {}, label('Ground'), h('span', { class: 'v', text: EVENT.venueShort })))),
    h('p', { class: 'tag intro d4', text: tagline }),
    h('p', { class: 'cue intro d5', 'aria-hidden': 'true' }, h('span', { text: 'Turn the page' }), chevron())));

  const count = h('section', { class: 'sec' },
    pic(lightsLight, lightsDark, '', 'art lights', 780, 274),
    sectionHead('01', 'Countdown', 'Until matchday'), countdown());

  const [weekday, ...dayRest] = EVENT.date.split(' ');   // "Monday / 21 December 2026": the day, month and year stay together so a narrow screen breaks after the weekday
  const row = (k, v, italic) => h('div', { class: 'row-line slide-r' }, label(k), h('span', { class: italic ? 'v it' : 'v', text: v }));
  const ground = h('section', { class: 'sec' },
    pic(standLight, standDark, 'Makes in a Manchester United shirt, one foot on a football', 'art cut person', 440, 952),
    sectionHead('02', 'The ground', 'Where and when'),
    h('div', { class: 'rows' }, row('Date', `${weekday} ${dayRest.join('\u00a0')}`), row('Kick-off', EVENT.kickOff), row('Venue', EVENT.venue), row('Then', EVENT.after)),
    h('p', { class: 'body rv', text: `We meet at ${EVENT.venueShort} at ${EVENT.kickOff}. Everyone pays for their own meal, so order whatever you like. Their steak special is R115 for a 200 g steak and chips. From there we go straight to a house in Northpine for cake. Not sure of the address? Ask me.` }),
    mapCard(), mapLinks(), saveTheDate());

  const kit = h('section', { class: 'sec' },
    pic(shirtLight, shirtDark, '', 'art cut shirt', 420, 484),
    sectionHead('03', 'Kit', 'Dress code'),
    h('p', { class: 'body rv', text: EVENT.dressCode }),
    h('div', { class: 'tiles' },
      h('div', { class: 'tile pop' }, svg('svg', { viewBox: '0 0 200 200', 'aria-hidden': 'true' }, svg('path', { d: SHIRT })), h('span', { text: 'Your jersey' })),
      h('div', { class: 'tile pop red' }, svg('svg', { viewBox: '0 0 200 200', 'aria-hidden': 'true' }, svg('path', { d: SHIRT })), h('span', { text: 'No jersey? Red' }))));

  const rsvp = h('section', { class: 'sec', id: 'rsvp' },
    pic(signingLight, signingDark, 'Makes holding up a Manchester United shirt', 'art cut person', 460, 939),
    sectionHead('04', 'Your reply', 'Join the squad', 'rsvp-h'),
    h('p', { class: 'body rv', text: "Already replied? You're on the list. Reply again with the same email only to change your answer." }),
    h('p', { class: 'body rv', text: `Reply by ${EVENT.replyBy} so I have a final count.` }),
    h('div', { class: 'ticket' },
      h('div', { class: 'stub-top', 'aria-hidden': 'true' }, label('Admission · Thirty'), h('span', { class: 'label', text: SHORT_DATE })),
      reply.el));

  const foot = h('footer', { class: 'foot' },
    pic(waveLight, waveDark, 'Makes waving', 'art cut person end', 440, 954),
    h('div', { class: 'rule c end', 'aria-hidden': 'true' }), h('p', { class: 'serif rv end', text: 'See you on matchday' }), label(EVENT.host));

  const page = h('main', { id: 'inv', class: 'pg' }, bar, cover, count, ground, kit, rsvp, foot);
  const head = cover.querySelector('h1');

  // The gate: opening plays the ribbon, the lid and the rising card (CSS), then the page grows out of the card's spot and the gate goes.
  const gate = giftBox((g, card) => {
    const done = () => { g.remove(); document.documentElement.classList.remove('gated'); head.focus({ preventScroll: true }); };
    if (reduced()) { done(); return; }
    g.classList.add('open');
    setTimeout(() => {
      const r = card.getBoundingClientRect(), m = page.getBoundingClientRect();
      const from = `inset(${r.top - m.top}px ${m.right - r.right}px ${m.bottom - r.bottom}px ${r.left - m.left}px round 2px)`;
      page.style.transformOrigin = `${r.left - m.left + r.width / 2}px ${r.top - m.top + r.height / 2}px`;
      const grow = page.animate([{ clipPath: from, transform: 'scale(.82)' }, { clipPath: 'inset(0 0 0 0 round 0)', transform: 'none' }], { duration: 1250, easing: 'cubic-bezier(.7,0,.2,1)' });
      document.documentElement.classList.remove('gated');   // the page shows (inside the clip) and its intro starts
      g.classList.add('zoom');
      grow.finished.catch(() => {}).then(() => { page.style.removeProperty('transform-origin'); done(); });
    }, 2000);
  });
  document.documentElement.classList.add('gated');

  return { el: h('div', { class: 'invite' }, page, gate.el) };
}

// The line-drawn jersey (the dress-code tiles).
const SHIRT = 'M70 22 L38 32 L8 64 L32 92 L50 78 L50 186 L150 186 L150 78 L168 92 L192 64 L162 32 L130 22 Q100 44 70 22 Z';
