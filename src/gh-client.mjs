// T-0406 (2026-12-31): one GitHub account for the board sync, through the gh program. Its sign-in is in a folder of its own (GH_CONFIG_DIR) or, without dir, the usual one; no token is read here.
//   openGhClient({ login, dir, run, env }) -> whoami, repos, findBoard, makeBoard, prepare, items, createIssue, addItem, setCard, editIssue, comment, recent
// The words of a ticket go in over stdin, so no process list shows them. A fault is one word (why); the text GitHub gave with it stays here.
import { execFile } from 'node:child_process';
import { WORDS } from './gh-sync-rules.mjs';

const fault = (why) => Object.assign(new Error(`GitHub: ${why}`), { why });
const COLOURS = { Inbox: 'GRAY', Ready: 'BLUE', Building: 'YELLOW', Paused: 'GRAY', Review: 'PURPLE', 'Waiting for owner': 'ORANGE', Done: 'GREEN', Duplicate: 'GRAY' };
const runGh = (args, input, env) => new Promise((resolve, reject) => {
  const child = execFile('gh', args, { env, timeout: 30_000, killSignal: 'SIGKILL', maxBuffer: 32 * 1024 * 1024, encoding: 'utf8' }, (e, stdout, stderr) => (e ? reject(Object.assign(e, { stdout, stderr })) : resolve(stdout)));
  child.stdin.on('error', () => {}); child.stdin.end(input ?? '');
});
function whyOf(e) {
  if (e.code === 'ENOENT') return 'no gh'; if (e.killed || e.signal) return 'timeout'; const all = `${e.stderr ?? ''}\n${e.stdout ?? ''}`;
  if (/rate.?limit|RATE_LIMITED|abuse detection|submitted too quickly/i.test(all)) return 'limit'; if (/INSUFFICIENT_SCOPES/.test(all)) return 'no permission'; if (/gh auth login|HTTP 401|Bad credentials/i.test(all)) return 'signed out'; if (/NOT_FOUND|HTTP 404/.test(all)) return 'not found'; if (/FORBIDDEN|HTTP 403/.test(all)) return 'no permission'; return 'failed';
}

export function openGhClient({ login, dir = null, run = runGh, env = process.env }) {
  const child = { PATH: env.PATH ?? '', HOME: env.HOME ?? '', LANG: 'C.UTF-8', GH_PROMPT_DISABLED: '1', GH_NO_UPDATE_NOTIFIER: '1', NO_COLOR: '1', ...(dir ? { GH_CONFIG_DIR: dir } : {}) };
  const gh = async (args, input) => { try { return await run(args, input, child); } catch (e) { throw fault(whyOf(e)); } };
  async function ask(query, variables = {}) {
    const text = await gh(['api', 'graphql', '--input', '-'], JSON.stringify({ query, variables })); let out; try { out = JSON.parse(text); } catch { throw fault('bad answer'); }
    if (out.errors?.length) throw fault(whyOf({ stdout: JSON.stringify(out.errors) })); return out.data;
  }
  const change = (name, type, back) => async (input) => (await ask(`mutation($input:${type}!){${name}(input:$input){${back}}}`, { input }))[name];
  async function all(query, variables, pick) { const out = []; let after = null; do { const page = pick(await ask(query, { ...variables, after })); if (!page) throw fault('not found'); out.push(...page.nodes); after = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null; } while (after && out.length < 5000); return out; }
  const PAGE = 'pageInfo{hasNextPage endCursor}'; let fields = null;
  const createIssue = change('createIssue', 'CreateIssueInput', 'issue{id number url projectItems(first:10){nodes{id project{id}}}}'), addItem = change('addProjectV2ItemById', 'AddProjectV2ItemByIdInput', 'item{id}'), updateIssue = change('updateIssue', 'UpdateIssueInput', 'issue{id}'), closeIssue = change('closeIssue', 'CloseIssueInput', 'issue{id}'), reopenIssue = change('reopenIssue', 'ReopenIssueInput', 'issue{id}'), addComment = change('addComment', 'AddCommentInput', 'subject{id}');
  return {
    login,
    async whoami() { const text = await gh(['api', '-i', 'user']); const [head, ...rest] = text.split(/\r?\n\r?\n/); let me; try { me = JSON.parse(rest.join('\n\n')); } catch { throw fault('bad answer'); } return { login: me.login, scopes: (/^x-oauth-scopes:(.*)$/im.exec(head)?.[1] ?? '').split(',').map((x) => x.trim()).filter(Boolean) }; },
    repos: async () => (await all(`query($after:String){viewer{repositories(first:100,after:$after,ownerAffiliations:OWNER){${PAGE} nodes{id nameWithOwner isPrivate isArchived isFork hasIssuesEnabled createdAt}}}}`, {}, (d) => d.viewer.repositories)).map((r) => ({ id: r.id, name: r.nameWithOwner, private: r.isPrivate, archived: r.isArchived, fork: r.isFork, issues: r.hasIssuesEnabled, at: r.createdAt })),
    async findBoard(title) { const b = (await all(`query($after:String){viewer{projectsV2(first:50,after:$after){${PAGE} nodes{id title url closed}}}}`, {}, (d) => d.viewer.projectsV2)).find((x) => x.title === title && !x.closed); return b ? { id: b.id, title: b.title, url: b.url } : null; },
    async makeBoard(title) { const me = (await ask('query{viewer{id}}')).viewer.id; const p = (await ask('mutation($input:CreateProjectV2Input!){createProjectV2(input:$input){projectV2{id title url}}}', { input: { ownerId: me, title } })).createProjectV2.projectV2; return { id: p.id, title: p.title, url: p.url }; }, // a new board is private
    async prepare(board, words) {
      const have = (await ask('query($id:ID!){node(id:$id){... on ProjectV2{fields(first:50){nodes{... on ProjectV2FieldCommon{id name} ... on ProjectV2SingleSelectField{id name options{id name color description}}}}}}}', { id: board.id })).node.fields.nodes; let status = have.find((f) => f.name === 'Status' && f.options), key = have.find((f) => f.name === 'Desk key'); if (!status) throw fault('no Status field');
      if (words.some((w) => !status.options.some((o) => o.name === w))) { const was = new Map(status.options.map((o) => [o.name, o]));
        const own = status.options.filter((o) => !words.includes(o.name) && !['Todo', 'In Progress'].includes(o.name)); // a column that a person made stays
        status = (await ask('mutation($input:UpdateProjectV2FieldInput!){updateProjectV2Field(input:$input){projectV2Field{... on ProjectV2SingleSelectField{id options{id name}}}}}', { input: { fieldId: status.id, singleSelectOptions: [...words.map((name) => ({ ...(was.has(name) ? { id: was.get(name).id } : {}), name, color: was.get(name)?.color ?? COLOURS[name] ?? 'GRAY', description: was.get(name)?.description ?? '' })), ...own.map(({ id, name, color, description }) => ({ id, name, color, description }))] } })).updateProjectV2Field.projectV2Field; }
      if (!key) key = (await ask('mutation($input:CreateProjectV2FieldInput!){createProjectV2Field(input:$input){projectV2Field{... on ProjectV2FieldCommon{id}}}}', { input: { projectId: board.id, dataType: 'TEXT', name: 'Desk key' } })).createProjectV2Field.projectV2Field;
      fields = { status: status.id, options: new Map(status.options.map((o) => [o.name, o.id])), key: key.id };
    },
    items: async (board) => (await all(`query($id:ID!,$after:String){node(id:$id){... on ProjectV2{items(first:100,after:$after){${PAGE} nodes{id fieldValueByName(name:"Status"){... on ProjectV2ItemFieldSingleSelectValue{name}} content{__typename ... on Issue{id number title state url repository{nameWithOwner}}}}}}}}`, { id: board.id }, (d) => d.node?.items)).filter((x) => x.content?.__typename === 'Issue').map((x) => ({ item: x.id, issue: x.content.id, repo: x.content.repository.nameWithOwner, number: x.content.number, title: x.content.title, closed: x.content.state === 'CLOSED', status: x.fieldValueByName?.name ?? null, url: x.content.url })),
    async createIssue({ repo, title, body, board }) { const i = (await createIssue({ repositoryId: repo, title, body, ...(board ? { projectV2Ids: [board] } : {}) })).issue; return { issue: i.id, number: i.number, url: i.url, item: i.projectItems?.nodes?.find((x) => x.project?.id === board)?.id ?? null }; },
    addItem: async (board, issue) => (await addItem({ projectId: board.id, contentId: issue })).item.id,
    async setCard(board, item, { state, key }) {
      if (!fields) throw fault('board not ready'); const parts = [], head = ['$board:ID!', '$item:ID!'], v = { board: board.id, item }; const put = (name, field, value) => parts.push(`${name}:updateProjectV2ItemFieldValue(input:{projectId:$board,itemId:$item,fieldId:${field},value:${value}}){clientMutationId}`);
      if (state) { const id = fields.options.get(WORDS[state]); if (!id) throw fault('no such state'); head.push('$status:ID!', '$option:String!'); Object.assign(v, { status: fields.status, option: id }); put('a', '$status', '{singleSelectOptionId:$option}'); } if (key) { head.push('$field:ID!', '$key:String!'); Object.assign(v, { field: fields.key, key }); put('b', '$field', '{text:$key}'); }
      await ask(`mutation(${head.join(',')}){${parts.join(' ')}}`, v);
    },
    async editIssue(issue, { title, body, closed, why }) { if (title !== undefined || body !== undefined) await updateIssue({ id: issue, ...(title !== undefined ? { title } : {}), ...(body !== undefined ? { body } : {}) }); if (closed === true) await closeIssue({ issueId: issue, stateReason: why === 'DUPLICATE' ? 'NOT_PLANNED' : 'COMPLETED' }); if (closed === false) await reopenIssue({ issueId: issue }); },
    comment: (issue, text) => addComment({ subjectId: issue, body: text }),
    async recent(repo, since) { const [owner, name] = repo.split('/'); return (await all(`query($owner:String!,$name:String!,$since:DateTime,$after:String){repository(owner:$owner,name:$name){issues(first:100,after:$after,filterBy:{since:$since},orderBy:{field:CREATED_AT,direction:DESC}){${PAGE} nodes{id number title body state url createdAt author{login}}}}}`, { owner, name, since }, (d) => d.repository?.issues)).map((i) => ({ issue: i.id, number: i.number, title: i.title, body: i.body, author: i.author?.login ?? null, at: i.createdAt, closed: i.state === 'CLOSED', url: i.url })); },
  };
}
