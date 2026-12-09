// Host dashboard: read-only RSVP check for Makes' phone. One Convex action, host:dashboard, called with ConvexHttpClient.
// The host key is typed into a password field and held in memory only: never in the URL, storage or cookies, and cleared
// on pagehide. Every guest string is rendered with textContent (never innerHTML). No subscriptions: Refresh re-asks.
// Raw responses and errors are never logged.
import './host.css';
import { ConvexHttpClient } from 'convex/browser';
import { api } from '../../convex/_generated/api.js';
import { headcount, tableList, tableText, stillDeciding, chipCounts, daysToGo, daysAgo, ago, plural } from './figures.js';

const TIMEOUT_MS = 10000;
const CONVEX_URL = (import.meta.env.VITE_CONVEX_URL || '').replace(/\/+$/, '');
const app = document.getElementById('app');

let gen = 0, key = '', data = null, loadedAt = 0, filter = 'all', newestFirst = true, busy = false, http = null;

const el = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else if (k === 'on') for (const [ev, fn] of Object.entries(v)) n.addEventListener(ev, fn);
    else if (v === true) n.setAttribute(k, '');
    else if (v !== false && v != null) n.setAttribute(k, String(v));
  }
  n.append(...kids.filter((x) => x != null));
  return n;
};

const when = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Johannesburg', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false });
const sast = (ms) => `${when.format(new Date(ms))} SAST`;
const seat = (n) => `Seat ${String(n).padStart(3, '0')}`;
const LABEL = { yes: 'Yes', maybe: 'Maybe', no: 'No' };

function call() {
  if (!CONVEX_URL) return Promise.resolve({ status: 'service_unavailable' });
  http ??= new ConvexHttpClient(CONVEX_URL, { skipConvexDeploymentUrlCheck: !!import.meta.env.DEV, logger: false });
  return new Promise((res, rej) => {
    const id = setTimeout(() => rej(new Error('timeout')), TIMEOUT_MS);
    http.action(api.host.dashboard, { key }).then((v) => { clearTimeout(id); res(v); }, (e) => { clearTimeout(id); rej(e); });
  });
}

// Asks for the dashboard. Resolves to { ok: true } or { ok: false, message, off }; a denied key drops back to the form.
async function load() {
  const mine = ++gen;
  try {
    const r = await call();
    // Locked or hidden while this was in flight: drop the reply so it can't re-render the dashboard.
    if (mine !== gen || !key) return { ok: false, stale: true };
    if (r.status === 'ok') { data = r; loadedAt = Date.now(); return { ok: true }; }
    data = null;
    if (r.status === 'denied') { key = ''; return { ok: false, message: "That key didn't work.", off: false }; }
    key = '';
    return { ok: false, message: 'The dashboard is switched off.', off: true };
  } catch {
    if (mine !== gen || !key) return { ok: false, stale: true };
    return { ok: false, message: "Couldn't reach the server. Try again.", off: false, keep: true };
  }
}

function showForm(msg) {
  data = null;
  const pw = el('input', { type: 'password', id: 'key', name: 'key', autocomplete: 'current-password', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', required: true });
  const btn = el('button', { type: 'submit', class: 'primary', text: 'Open dashboard' });
  const status = el('p', { class: 'msg', role: 'alert', hidden: true });
  const say = (m) => { status.hidden = !m; status.textContent = m ? m.message : ''; status.classList.toggle('off', !!m?.off); };
  const form = el('form', { autocomplete: 'on', on: { submit: async (e) => {
    e.preventDefault();
    if (busy || !pw.value) return;
    busy = true; btn.disabled = true; btn.textContent = 'Checking…'; say(null);
    key = pw.value;
    const r = await load();
    busy = false;
    if (r.stale) return;
    if (r.ok) { pw.value = ''; showDashboard(); return; }
    btn.disabled = false; btn.textContent = 'Open dashboard';
    if (!r.keep) pw.value = '';
    say(r); pw.focus();
  } } },
    // A username for the password manager to pair the key with; not a real field.
    el('input', { type: 'text', name: 'username', value: 'host', autocomplete: 'username', class: 'sr', tabindex: '-1', 'aria-hidden': 'true', readonly: true }),
    el('label', { for: 'key', text: 'Host key' }), pw, btn, status);
  app.replaceChildren(
    el('header', {}, el('p', { class: 'kicker', text: 'Thirty United' }), el('h1', { text: 'Host' }), el('p', { class: 'note', text: 'Enter the host key to see the replies.' })),
    form);
  if (msg) say(msg);
}

function showDashboard() {
  const { guests, declines } = data;
  const now = Date.now();
  const refresh = el('button', { type: 'button', text: 'Refresh', on: { click: async () => {
    if (busy) return;
    busy = true; refresh.disabled = true; refresh.textContent = 'Refreshing…';
    const r = await load();
    busy = false;
    if (r.stale) return;
    if (r.ok) { showDashboard(); return; }
    if (r.keep) { refresh.disabled = false; refresh.textContent = 'Refresh'; note.textContent = r.message; note.hidden = false; return; }
    showForm(r);
  } } });
  const lock = el('button', { type: 'button', text: 'Lock', on: { click: () => { clearAll(); showForm(); } } });
  const note = el('p', { class: 'msg', role: 'alert', hidden: true });

  // The headline numbers are counted from the guest rows (see figures.js), not read from data.summary.
  const h = headcount(guests);
  const bar = () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 100 10'); svg.setAttribute('preserveAspectRatio', 'none'); svg.setAttribute('class', 'split'); svg.setAttribute('aria-hidden', 'true');
    const total = h.yes + h.maybe + h.no || 1;
    let x = 0;
    for (const [cls, n] of [['y', h.yes], ['m', h.maybe], ['n', h.no]]) {
      const r = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      r.setAttribute('class', cls); r.setAttribute('x', String(x)); r.setAttribute('width', String((n / total) * 100)); r.setAttribute('height', '10');
      svg.append(r); x += (n / total) * 100;
    }
    return svg;
  };
  const days = daysToGo(now);
  const hero = el('section', { class: 'hero', 'aria-label': 'Headcount' },
    el('p', { class: 'kicker', text: 'Expected on the night' }),
    el('div', { class: 'big', text: String(h.expected) }),
    el('p', { class: 'cap', text: `${h.yes} Yes + ${h.plusOnes} plus-ones${days ? ` · ${plural(days, 'day', 'days')} to go` : ''}` }),
    bar(),
    el('p', { class: 'legend' }, ...[[h.yes, 'Yes'], [h.maybe, 'Maybe'], [h.no, 'No']].map(([n, l]) => el('span', {}, el('b', { text: String(n) }), l))),
    el('p', { class: 'stale', text: `If every Maybe comes: ${h.ifEveryMaybe}` }));

  // For the table: everyone saying Yes, one numbered line per seat. The copy is an explicit tap; the clipboard can't be cleared on Lock.
  const seats = tableList(guests);
  const copied = el('p', { class: 'copied', role: 'status' });
  const copyBtn = el('button', { type: 'button', class: 'copy', disabled: !seats.length, text: `Copy names (${seats.length})`, on: { click: async () => {
    try { await navigator.clipboard.writeText(tableText(seats)); copied.textContent = 'Copied'; copied.classList.remove('bad'); }
    catch { copied.textContent = "Couldn't copy"; copied.classList.add('bad'); }
  } } });
  const table = el('ol', { class: 'table' }, ...(seats.length ? seats.map((i) => el('li', {},
    el('span', { class: 'no', text: String(i.n) }),
    el('div', {},
      i.kind === 'guest' ? el('span', { class: 'pn', text: i.name }) : i.name ? el('span', { class: 'pn', text: i.name }) : el('span', { class: 'pn tbd', text: `+1 of ${i.of} (name not given)` }),
      i.kind === 'guest' && i.team ? el('span', { class: 'guest', text: ` · ${i.team}` }) : null,
      i.kind === 'plusOne' && i.name ? el('span', { class: 'guest', text: ` · +1 of ${i.of}` }) : null))) : [el('li', { class: 'empty', text: 'No Yes replies yet.' })]));

  // Still deciding: Maybe replies, oldest first, with how long they have waited.
  const maybes = stillDeciding(guests);
  const deciding = el('ul', { class: 'list' }, ...(maybes.length ? maybes.map((g) => el('li', {},
    el('div', { class: 'row1' }, el('span', { class: 'who', text: `${g.name} ${g.surname}` }), el('span', { class: 'pill maybe', text: 'Maybe' })),
    el('p', { class: 'meta', text: [g.plusOne ? (g.plusOneName ? `+1 ${g.plusOneName}` : '+1') : null, sast(g.updatedAt), ago(daysAgo(g.updatedAt, now))].filter(Boolean).join(' · ') }))) : [el('li', { class: 'empty', text: 'Nobody is undecided.' })]));

  const list = el('ul', { class: 'list' });
  const cc = chipCounts(guests);
  const chips = el('div', { class: 'chips', role: 'group', 'aria-label': 'Filter replies' });
  const sortBtn = el('button', { type: 'button', class: 'sortbtn' });
  const renderList = () => {
    const rows = guests.filter((g) => filter === 'all' || g.attending === filter).sort((a, b) => (newestFirst ? b.updatedAt - a.updatedAt : a.updatedAt - b.updatedAt));
    sortBtn.textContent = newestFirst ? 'Reply time: newest first' : 'Reply time: oldest first';
    chips.replaceChildren(...['all', 'yes', 'maybe', 'no'].map((f) => el('button', { type: 'button', 'aria-pressed': String(filter === f), text: `${f === 'all' ? 'All' : LABEL[f]} ${cc[f]}`, on: { click: () => { filter = f; renderList(); } } })));
    list.replaceChildren(...(rows.length ? rows.map((g) => el('li', {},
      el('div', { class: 'row1' }, el('span', { class: 'who', text: `${g.name} ${g.surname}` }), el('span', { class: `pill ${g.attending}`, text: LABEL[g.attending] })),
      el('p', { class: 'meta', text: [g.plusOne ? (g.plusOneName ? `+1 ${g.plusOneName}` : '+1') : 'No plus-one', g.team, seat(g.ticketNo), sast(g.updatedAt)].filter(Boolean).join(' · ') }))) : [el('li', { class: 'empty', text: 'No replies here yet.' })]));
  };
  sortBtn.addEventListener('click', () => { newestFirst = !newestFirst; renderList(); });
  renderList();

  const decl = [...declines].sort((a, b) => b.createdAt - a.createdAt);
  app.replaceChildren(
    el('div', { class: 'bar' }, el('div', {}, el('p', { class: 'kicker', text: 'Thirty United' }), el('h1', { text: 'Host' })), el('div', { class: 'acts' }, refresh, lock)),
    el('p', { class: 'note', text: `Updated ${sast(loadedAt)}` }), note, hero,
    el('h2', { text: 'For the table' }), el('p', { class: 'note', text: `Everyone saying Yes, with their plus-one. ${seats.length} seats.` }), table, copyBtn, copied,
    el('h2', { text: `Still deciding (${maybes.length})` }), el('p', { class: 'note', text: 'Maybe replies, oldest first. Nudge these before 12 Dec.' }), deciding,
    el('h2', { text: `Replies (${guests.length})` }), chips, sortBtn, list,
    el('h2', { text: `Name-only declines (${decl.length})` }),
    el('p', { class: 'note', text: 'Self-reported and unverified. Not counted above.' }),
    el('ul', { class: 'list' }, ...(decl.length ? decl.map((d) => el('li', {}, el('div', { class: 'row1' }, el('span', { class: 'who', text: `${d.firstName} ${d.surname}` }), el('span', { class: 'pill no', text: 'No' })), el('p', { class: 'meta', text: `Self-reported · ${sast(d.createdAt)}` }))) : [el('li', { class: 'empty', text: 'None.' })])));
}

// The key and everything rendered from it go on Lock and on pagehide (navigation, unload, bfcache); pagehide does not
// fire when the tab is merely backgrounded. Bumping gen makes any request still in flight stale.
function clearAll() { gen++; key = ''; data = null; loadedAt = 0; filter = 'all'; newestFirst = true; busy = false; }
addEventListener('pagehide', () => { clearAll(); app.replaceChildren(); });
addEventListener('pageshow', (e) => { if (e.persisted) showForm(); });

showForm();
