// T-0248 desk door (B4): the /api/limits routes. Off unless config.limits.on is exactly true.
// SKELETON (C7): functions throw 'not built'.

export const limitsEnabled = (config) => config?.limits?.on === true;

export async function limitsFromConfig() { throw new Error('not built'); }
export async function limitsRoute() { throw new Error('not built'); }
