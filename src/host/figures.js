// Host dashboard maths and lists, pure so they can be tested. Everything is counted from the guest rows the action returns.
// No DOM, no network. The client counts rather than trusting summary.plusOnes: the server's figure also includes plus-ones
// on Maybe and No replies, so it does not add up with the Yes headcount ("164 Yes + 13 plus-ones" is not the 170 expected).
import { EVENT } from '../matchday/config.js';
import { CALENDAR_EVENT } from '../lib/calendar.ts';

const DAY = 86400000;
// Kick-off: 21 Dec 2026, 17:30 SAST (UTC+2, no daylight saving).
export const KICK_OFF_MS = Date.parse(`${CALENDAR_EVENT.date}T${EVENT.kickOff}:00+02:00`);

export function headcount(guests) {
  const of = (a) => guests.filter((g) => g.attending === a);
  const yes = of('yes'), maybe = of('maybe');
  const yesPlus = yes.filter((g) => g.plusOne).length, maybePlus = maybe.filter((g) => g.plusOne).length;
  const expected = yes.length + yesPlus;
  return { yes: yes.length, maybe: maybe.length, no: of('no').length, plusOnes: yesPlus, expected, ifEveryMaybe: expected + maybe.length + maybePlus };
}

// Whole days until kick-off, rounded down; 0 once it has started.
export const daysToGo = (now, kickOff = KICK_OFF_MS) => Math.max(0, Math.floor((kickOff - now) / DAY));
// Whole days since a reply, rounded down.
export const daysAgo = (ms, now) => Math.max(0, Math.floor((now - ms) / DAY));
export const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
export const ago = (n) => (n === 0 ? 'today' : `${plural(n, 'day', 'days')} ago`);

const oldestFirst = (a, b) => a.updatedAt - b.updatedAt;
const full = (g) => `${g.name} ${g.surname}`;

// Everyone saying Yes, oldest reply first, each plus-one on their own line after their guest.
// Items: { n, kind: 'guest' | 'plusOne', name (null when a plus-one's name was not given), of (the guest's first name, plus-ones only), team }
export function tableList(guests) {
  const items = [];
  for (const g of guests.filter((x) => x.attending === 'yes').sort(oldestFirst)) {
    items.push({ n: items.length + 1, kind: 'guest', name: full(g), of: null, team: g.team || null });
    if (g.plusOne) items.push({ n: items.length + 1, kind: 'plusOne', name: g.plusOneName?.trim() || null, of: g.name, team: null });
  }
  return items;
}

// The plain-text list for the clipboard, one numbered line per seat. Teams are left out: it is a list of names.
export const tableText = (items) => items.map((i) => `${i.n}. ${i.kind === 'guest' ? i.name : i.name ? `${i.name} (+1 of ${i.of})` : `+1 of ${i.of} (name not given)`}`).join('\n');

// Maybe replies, oldest first.
export const stillDeciding = (guests) => guests.filter((g) => g.attending === 'maybe').sort(oldestFirst);

export const chipCounts = (guests) => ({ all: guests.length, yes: guests.filter((g) => g.attending === 'yes').length, maybe: guests.filter((g) => g.attending === 'maybe').length, no: guests.filter((g) => g.attending === 'no').length });
