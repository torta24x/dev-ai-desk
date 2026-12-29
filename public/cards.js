// The board page as two cards in one window (dual.js): Board and Activity. The board's own parts (filters and
// columns) move into the Board card and keep working as before; the Activity card is the live Flow view (activity.js).
// board: { config(), tickets(), cols, viewer(), busy(), parts: [elements], render() } from the page's own script.
import { mountDual, miniBoard, drawMiniBoard } from './dual.js';
import { createActivity } from './activity.js';

const every = (fn, ms) => { const id = setInterval(fn, ms); return () => clearInterval(id); };

// onFocus(id): told after every focus change (the tab strip follows it); hidden() -> true while another view (the CI tab)
// covers the cards: the Activity poll rests then (T-0112). address: the Activity tab's part of the address (public/address.js).
export function wireCards({ document, root, board, api, storage = null, schedule = every, now = () => Date.now(), overlay = globalThis.DeskOverlay, onFocus = null, hidden = () => false, address = null }) {
  const config = board.config() ?? {};
  const dualConfig = { focused: 0.9, refreshMs: 30000, ...(config.dual ?? {}) };
  let dual = null;
  // Delta 2026-12-29 (T-0328): the page clock. Activity is a core part beside the Board: read on the same beat, drawn in the same moment.
  const clock = board.clock ?? null; const beat = clock ? (fn) => clock.every(fn, { core: true }) : schedule;
  const onClock = clock ? { land: clock.land, beatAt: () => clock.state().at, roundAt: () => clock.state().round, flight: clock.flight, why: clock.why, waitMs: Math.min(500, clock.state().rateMs / 20) } : {};
  const activity = createActivity({ document, api, now, schedule: beat, ...onClock, refreshMs: dualConfig.refreshMs,
    address, openTicket: (key) => board.openTicket?.(key), tickets: () => board.allTickets?.() ?? board.tickets(),
    openPanel: (el, opts) => dual.openPanel('activity', el, opts), isFocused: () => !hidden() && dual?.focused() === 'activity' });
  const boardCard = {
    id: 'board', title: 'Board',
    render(el) { for (const p of board.parts) if (p.parentNode !== el) el.append(p); board.render(); },
    mini(el) { drawMiniBoard(el, miniBoard(board.tickets(), board.cols)); },
  };
  const activityCard = { id: 'activity', title: 'Activity', render: (el) => activity.render(el), mini: (el) => (clock ? undefined : activity.mini(el)) };
  dual = mountDual({ root, cards: [boardCard, activityCard], config: dualConfig, storage, viewer: board.viewer, busy: () => board.busy() || hidden(), schedule: clock ? clock.schedule : schedule, overlay, document, onFocus, mini: false, keys: false }); // Delta 2026-12-29 (T-0336): one card in front; the side tabs (tabs.js) own [ and ]
  const home = dual.body('board'); for (const p of board.parts) if (p.parentNode !== home) home.append(p); // the board lives in its card even while narrow
  const deaf = clock?.onState((s) => activity.onClock(s));
  return { dual, activity, destroy() { deaf?.(); activity.destroy(); dual.destroy(); } };
}
