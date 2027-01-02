// HND-T100 [sev:high] Dev Desk T-0247: the bridge that Chrome starts for its Claude extension is no session: it holds no conversation, so it does not stop a handover.
// Seen 2 January 2027: a dry run failed with "a Claude runs that is not one of the sessions: ... under chrome".
// s1 the bridge, by its name and by its file. s2 the word anywhere else does not hide a real Claude. Mutant: the word looked for anywhere in the line.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isClaude } from '../src/handover-keys.mjs';

const F = '/made/up/claude-code/bin/claude.exe', B = '--chrome-native-host';
test('HND-T100 s1 the bridge of Chrome is no Claude session', () => { for (const [t, exe] of [[[F, B], F], [['claude', B], null], [['claude', B], F], [['/usr/bin/node', '/made/up/claude-code/cli.js', B], '/usr/bin/node']]) assert.equal(isClaude(t, exe), false, String([t, exe])); });
test('HND-T100 s2 a real Claude stays one, also with that word later in its line', () => { for (const t of [[F], [F, '--resume', 'x'], [F, '--resume', B], [F, '-p', `what is ${B}`], [F, `${B}s`]]) assert.equal(isClaude(t, F), true, String(t)); });
