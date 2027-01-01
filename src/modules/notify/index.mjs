// Notify (T-0425): one message to the webhook of the Notify connector when a ticket starts to wait for the owner.
// 2027-01-01 (T-0425): the rows are the Notify connectors of the connectors store, which also keeps the address sealed: no second store.
import { testConnector } from '../../connector-tests.mjs';
import { openNotify } from '../../notify.mjs';
import { LIMITS, defineModule } from '../contract.mjs';

const first = (connectors) => connectors?.list().find((c) => c.kind === 'notify') ?? null;

export default defineModule({
  kind: 'notify', label: 'Notify', about: 'A message to your webhook when a ticket waits for the owner', instances: 'many',
  // The desk of today always has it, and it is quiet while no Notify connector is there; config.json says nothing of it.
  legacy: () => ({ on: true, values: {} }),
  async test(values, ctx) {
    const c = first(ctx.connectors); if (!c) return { ok: false, why: 'no Notify connector yet', fix: 'Add one on the Connectors page and set its address' };
    const { ok, why, fix } = await testConnector(c, { secrets: ctx.connectors.secrets, home: ctx.home, allMs: LIMITS.testMs - 1000 });
    return ok ? { ok: true } : { ok: false, why, fix };
  },
  async start(ctx) {
    const connectors = ctx.connectors ?? { list: () => [] }, notify = openNotify({ connectors });
    return { part: { notify }, stop: () => notify.stop(LIMITS.stopMs - 1000), status: () => ({ ok: true, note: first(connectors) ? 'sends to the Notify connector' : 'no Notify connector yet' }) };
  },
});
