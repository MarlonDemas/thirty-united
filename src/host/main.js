// Host dashboard: read-only RSVP check for Makes' phone. One Convex action, host:dashboard, called with ConvexHttpClient.
// The host key is typed into a password field and held in memory only: never in the URL, storage or cookies, and cleared
// on pagehide. Every guest string is rendered with textContent (never innerHTML). No subscriptions: Refresh re-asks.
// Raw responses and errors are never logged.
import './host.css';
import { ConvexHttpClient } from 'convex/browser';
import { api } from '../../convex/_generated/api.js';

const TIMEOUT_MS = 10000;
const CONVEX_URL = (import.meta.env.VITE_CONVEX_URL || '').replace(/\/+$/, '');
const app = document.getElementById('app');

let gen = 0, key = '', data = null, filter = 'all', newestFirst = true, busy = false, http = null;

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
    if (r.status === 'ok') { data = r; return { ok: true }; }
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
  const { summary: s, guests, declines } = data;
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

  const stat = (n, l, cls) => el('li', { class: cls || false }, el('span', { class: 'n', text: String(n) }), el('span', { class: 'l', text: l }));
  const counts = el('ul', { class: 'counts', 'aria-label': 'Headcount' },
    stat(s.yes, 'Yes'), stat(s.maybe, 'Maybe'), stat(s.no, 'No'),
    stat(s.plusOnes, 'Plus-ones'), stat(s.expectedHeadcount, 'Expected headcount (Yes + their plus-ones)', 'big'));

  const list = el('ul', { class: 'list' });
  const chips = el('div', { class: 'chips', role: 'group', 'aria-label': 'Filter replies' });
  const sortBtn = el('button', { type: 'button', class: 'sortbtn' });
  const renderList = () => {
    const rows = guests.filter((g) => filter === 'all' || g.attending === filter).sort((a, b) => (newestFirst ? b.updatedAt - a.updatedAt : a.updatedAt - b.updatedAt));
    sortBtn.textContent = newestFirst ? 'Reply time: newest first' : 'Reply time: oldest first';
    chips.replaceChildren(...['all', 'yes', 'maybe', 'no'].map((f) => el('button', { type: 'button', 'aria-pressed': String(filter === f), text: f === 'all' ? 'All' : LABEL[f], on: { click: () => { filter = f; renderList(); } } })));
    list.replaceChildren(...(rows.length ? rows.map((g) => el('li', {},
      el('div', { class: 'row1' }, el('span', { class: 'who', text: `${g.name} ${g.surname}` }), el('span', { class: `pill ${g.attending}`, text: LABEL[g.attending] })),
      el('p', { class: 'meta', text: [g.plusOne ? (g.plusOneName ? `+1 ${g.plusOneName}` : '+1') : 'No plus-one', g.team, seat(g.ticketNo), sast(g.updatedAt)].filter(Boolean).join(' · ') }))) : [el('li', { class: 'empty', text: 'No replies here yet.' })]));
  };
  sortBtn.addEventListener('click', () => { newestFirst = !newestFirst; renderList(); });
  renderList();

  const decl = [...declines].sort((a, b) => b.createdAt - a.createdAt);
  app.replaceChildren(
    el('div', { class: 'bar' }, el('div', {}, el('p', { class: 'kicker', text: 'Thirty United' }), el('h1', { text: 'Host' })), el('div', { class: 'acts' }, refresh, lock)),
    note, counts,
    el('h2', { text: `Replies (${guests.length})` }), chips, sortBtn, list,
    el('h2', { text: `Name-only declines (${decl.length})` }),
    el('p', { class: 'note', text: 'Self-reported and unverified. Not counted above.' }),
    el('ul', { class: 'list' }, ...(decl.length ? decl.map((d) => el('li', {}, el('div', { class: 'row1' }, el('span', { class: 'who', text: `${d.firstName} ${d.surname}` }), el('span', { class: 'pill no', text: 'No' })), el('p', { class: 'meta', text: `Self-reported · ${sast(d.createdAt)}` }))) : [el('li', { class: 'empty', text: 'None.' })])));
}

// The key and everything rendered from it go on Lock and on pagehide (navigation, unload, bfcache); pagehide does not
// fire when the tab is merely backgrounded. Bumping gen makes any request still in flight stale.
function clearAll() { gen++; key = ''; data = null; filter = 'all'; newestFirst = true; busy = false; }
addEventListener('pagehide', () => { clearAll(); app.replaceChildren(); });
addEventListener('pageshow', (e) => { if (e.persisted) showForm(); });

showForm();
