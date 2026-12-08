// matchday-rsvp: entry point. Builds the invitation (the gift box, the programme and the reply ticket) into #ui.
// __start flags that the invitation has rendered (the e2e helpers wait for it).
import './programme.css';
import { createInvite } from './invite.js';

window.__start = false;
history.scrollRestoration = 'manual';   // the gift box always opens onto the cover
scrollTo(0, 0);
const invite = createInvite();
document.getElementById('ui').append(invite.el);
document.getElementById('boot')?.remove();
window.__start = true;
