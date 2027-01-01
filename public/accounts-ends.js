// When a saved sign-in ends, in words (T-0431). Pure: the accounts page and the dry run of a handover both read it.
// Nothing here renews a sign-in. Only a row whose renew.state is not off (accounts.renew in the config) is called ready until a date.
export const WARN_DAYS = 10;
const DAY = 86_400_000;
const msOf = (iso) => { const ms = typeof iso === 'string' ? Date.parse(iso) : NaN; return Number.isFinite(ms) ? ms : null; };

// '28 January 2027' in local time. zone: for a test.
export const dayWords = (iso, zone) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: zone });
// '18:40', or '18:40 on 2 January 2027' when that is another day than now.
export const timeWords = (iso, now = Date.now()) => { const d = new Date(iso), t = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }); return d.toDateString() === new Date(now).toDateString() ? t : `${t} on ${dayWords(iso)}`; };
export const daysLeftWords = (n) => `${n} ${n === 1 ? 'day' : 'days'} left`;

// a = { signedIn, accessEndsAt, signInEndsAt }. code: none (not signed in), ended, unknown (no end date), soon, good.
// accessOver: the short part of the sign-in is over, so this copy does not work until Claude renews it or somebody signs in again.
export function endState(a, now = Date.now(), warnDays = WARN_DAYS) {
  const end = msOf(a?.signInEndsAt), access = msOf(a?.accessEndsAt), daysLeft = end === null ? null : Math.max(0, Math.ceil((end - now) / DAY));
  const code = !a?.signedIn ? 'none' : end === null ? 'unknown' : end <= now ? 'ended' : daysLeft <= warnDays ? 'soon' : 'good';
  return { code, daysLeft, accessOver: access !== null && access <= now };
}

// The second line of a row on the accounts page, or null. live: Claude renews the short part of that one by itself.
export function rowLine(a, { live = false, now = Date.now(), warnDays = WARN_DAYS } = {}) {
  const { code, daysLeft, accessOver } = endState(a, now, warnDays);
  if (code === 'none') return null;
  if (code === 'ended') return 'Not ready. Press Sign in again.';
  const renew = live ? null : a.renew; // the live one is renewed by Claude itself
  if (renew && renew.state !== 'off') {
    if (renew.state === 'renewing') return 'Renewing now';
    if (renew.state === 'stopped') return 'Not ready. Press Sign in again.';
    if (['retry', 'rest'].includes(renew.state)) return `Not ready yet. Next try ${renew.nextAt ? `at ${timeWords(renew.nextAt, now)}` : 'in a minute'}.`;
    if (code === 'unknown') return 'Ready, end not known';
    return `Ready until ${dayWords(a.signInEndsAt)}${code === 'soon' ? '. Sign in again before then.' : ''}`;
  }
  const ends = code === 'unknown' ? 'End of sign-in not known' : `Sign-in ends ${dayWords(a.signInEndsAt)}`;
  if (accessOver && !live) return `${ends}. Sign in again before a handover.`;
  return code === 'soon' ? `${ends}, ${daysLeftWords(daysLeft)}. Sign in again before then.` : ends;
}
