// matchday-rsvp: the reply ticket on the invitation. The RSVP form, then the code card (or, for a name-only decline, the decline card), then the confirmation, all inside one box (#card).
// It saves through submit.js (one page-wide state), so a reply already saved shows its confirmation, never a fresh form. The page's one h1 is the cover, so every card heading here is an h2.
import { DATE_LINE } from './config.js';
import { h, fastLaneForm, confirmCard } from './ui.js';
import { codeCard, declineCard } from './codecard.js';
import { mapServerErrors, withAttending, nameOnly } from './fields.js';
import { getSent, closedText } from './submit.js';

// Returns { el }. The caller places el in the reply section.
export function createReply() {
  const el = h('div', { id: 'card', class: 'reply', role: 'group', 'aria-labelledby': 'rsvp-h' });
  let code = null, answers = null, settled = false;
  // The first render is quiet (the guest is still on the cover); every later state change moves focus to the new heading.
  const render = (mode, ...nodes) => {
    el.dataset.mode = mode; el.replaceChildren(...nodes);
    const focus = settled; settled = true;
    return focus;
  };
  const focusHead = () => el.querySelector('h2')?.focus();
  const showConfirm = (r) => { code?.dispose(); if (render(r.attending === 'no' ? 'confirm' : 'signed', ...confirmCard(r, { id: 'rp-h', level: 'h2', redRoom: true }))) focusHead(); };
  const showClosed = () => {
    code?.dispose();
    if (render('closed', h('p', { class: 'kicker', text: DATE_LINE }), h('h2', { id: 'rp-h', tabindex: '-1', text: "You've been called up" }), h('p', { class: 'closed', role: 'status', text: closedText() ?? '' }))) focusHead();
  };
  const showCode = () => {
    if (closedText()) { showClosed(); return; }
    code?.dispose();
    const { side, values } = answers;
    const to = { onSaved: showConfirm, onClosed: showClosed, onFix: (errs) => showForm(mapServerErrors(errs, true)) };
    code = nameOnly(withAttending(side, values)) ? declineCard({ getValues: () => withAttending(side, values), id: 'rp-cc', level: 'h2', ...to })   // "Have you replied before?" = No: name-only, no code
      : codeCard({ side, getValues: () => withAttending(side, values), setEmail: (e) => { values.email = e; }, id: 'rp-cc', level: 'h2', redRoom: true, ...to });
    if (render('code', ...code.nodes)) focusHead();
    code.start();
  };
  const showForm = (errors = null) => {
    const { form, setErrors } = fastLaneForm({ capped: false, redRoom: true, init: answers ? withAttending(answers.side, answers.values) : {}, errors,
      onSend: ({ side, values }) => { answers = { side, values: { ...values } }; showCode(); } });
    // returning to fix answers: the first invalid field takes focus; with no field errors (kill switch, rate limit), the heading
    if (render('form', h('h2', { id: 'rp-h', class: 'sr', tabindex: '-1', text: 'Your reply' }), form) && !(errors && setErrors?.(errors))) focusHead();
  };
  if (getSent()) showConfirm(getSent());
  else if (closedText()) showClosed();
  else showForm();
  return { el };
}
