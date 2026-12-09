// matchday-rsvp CONFIG: the one place an organiser edits. EVENT = every event fact; FIELDS = the RSVP questions (fields.js).
// No imports, so every module can read it without circular-import trouble.
// Makes's 30th (DESIGN.md sections 2 and 3). Kick-off is 17:30 SAST (UTC+2).
export const EVENT = {
  title: 'Makes turns 30', date: 'Monday 21 December 2026', venue: 'Corner Deck, Brackenfell', venueShort: 'Corner Deck', kickOff: '17:30', replyBy: 'Saturday 12 December', after: 'Cake at a house in Northpine', host: 'Makes',
  tagline: '30 years in. Still playing to win.',
  dressCode: 'Semi-casual, in your jersey. Any club, any sport, any era. No jersey? Wear red.',
  shortDate: '21 DEC 2026',   // the stamp on the shirt stub
  // The map: three "open in" links and the Google embed (loaded only when a guest taps "Show map"; netlify.toml frame-src allows google.com). lat/lng is the venue pin from the owner's share link.
  map: {
    google: 'https://www.google.com/maps/place/CORNER+DECK/@-33.8505032,18.6936346,17z/data=!3m1!4b1!4m6!3m5!1s0x1dcc56b495dda28d:0xdaa55cd68b184752!8m2!3d-33.8505032!4d18.6936346!16s%2Fg%2F11b7l3tj6c',
    apple: 'https://maps.apple.com/?q=Corner%20Deck&ll=-33.8505032,18.6936346',
    lat: -33.8505032, lng: 18.6936346,
    waze: 'https://waze.com/ul?ll=-33.8505032,18.6936346&navigate=yes',
    embed: 'https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3313.5195574124955!2d18.691059676382668!3d-33.85049871811243!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x1dcc56b495dda28d%3A0xdaa55cd68b184752!2sCORNER%20DECK!5e0!3m2!1sen!2sza!4v1796792396238!5m2!1sen!2sza',
  },
  // The POPIA short notice shown before any personal field. Placeholders in [brackets] are NOT real values.
  privacy: {
    responsibleParty: 'Marlon Demas',                                        // who is the "responsible party" under POPIA
    contact: 'demasmarlon@gmail.com',                                        // where guests ask to see, correct or delete their details
    retention: 'within 30 days after the event, by 20 January 2027',         // when the details are deleted; read as "I delete your details <retention>."
    policyUrl: 'https://thirty-united.netlify.app/privacy/',                 // full notice; shown as a link only once it starts with https://
  },
};
// The invite key travels in the link (?k=). Same text for a missing key and for the server's invalid_link.
export const MISSING_KEY_MESSAGE = 'This link is missing its invite key. Ask Makes to send you the full link.';
// Version string sent with every RSVP so the server can tell which privacy notice the guest saw. Bump it whenever EVENT.privacy or the notice wording changes (convex/lib/declineValidation.ts allow-lists the exact string, so bump both together). Must match /^[a-z0-9.-]{1,32}$/.
export const NOTICE_VERSION = 'popia-2026-12-v4';
export const DATE_LINE = `${EVENT.date} \u00b7 ${EVENT.venue}`;

// ---- validation ----------------------------------------------------------------------------------------------------------
// Strips controls (Cc), format characters (Cf), lone surrogates (Cs), default-ignorable code points (soft hyphen, fillers, variation selectors, tags, ALM, WJ, BOM...) and U+2028/2029, then NFC-normalises.
// ZWNJ/ZWJ (U+200C/U+200D) survive only with { joiners: true } AND between two letters/marks (Persian, Hindi, ...); everywhere else they go. Callback form, not lookbehind: a SyntaxError here would also break the fallback page.
const STRIP = /(?![\u200C\u200D])[\p{Cc}\p{Cf}\p{Cs}\p{Default_Ignorable_Code_Point}\u2028\u2029]/gu;
const LETTER_MARK = /[\p{L}\p{M}]/u, JOINER = /[\u200C\u200D]/g, LAST_CP = /[\s\S]$/u, FIRST_CP = /^[\s\S]/u;
export const clean = (s, { joiners = false } = {}) => String(s ?? '').replace(STRIP, '')
  .replace(JOINER, (m, i, t) => (joiners && LETTER_MARK.test(t.slice(0, i).match(LAST_CP)?.[0] ?? '') && LETTER_MARK.test(t.slice(i + 1).match(FIRST_CP)?.[0] ?? '') ? m : ''))
  .normalize('NFC').trim();
