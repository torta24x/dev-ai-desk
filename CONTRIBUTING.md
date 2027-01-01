# Contributing

Thanks for helping. Dev-orch is a small Node project with no runtime dependencies.

## Setup

- Node 22.13 or newer.
- `npm test` runs the whole suite (`node --test` with a preload that gives each test process its own temp folder). It must be green before you open a pull request.
- Copy `config.example.json` to `config.json` and `.env.example` to `.env` to run the server (`npm start`).

## Tests

- Test files live in `test/<slug>.test.mjs`.
- Each file starts with a header line: `// <IDs> [sev:high] Dev-orch: <what>`, then one line per test ID section.
- Test IDs look like `AREA-T01`. Search the repo for the id before you use a new one.
- Write the test first, see it fail, then write the code. Check each new assertion by breaking the code once and seeing it fail.
- `npm test` runs `test/**/*.test.mjs` only. A helper under `test/` never ends in `.test.mjs`.
- One file: `npm run test:file -- test/<slug>.test.mjs`. Always name a file: without one, node also runs the helpers and fixtures. A bare `node --test <file>` works too, but leaves its temp folders behind.
- The preload (`test/helpers/own-tmp.mjs`) removes the temp folder at exit. On Linux the next run with the same `TMPDIR`, in the same boot, also removes folders of killed runs; on macOS (no `/proc`) those stay.
- A test's own `process.on('exit')` hook runs after the temp folder is gone. Clean up in `t.after` or `after` when it needs the folder.

## Style

- Plain ASCII in every file: no long dashes, arrows or other symbols.
- No private values in tracked files: no personal names, machine names, home paths, LAN addresses, emails or tokens. Use `example.com`, `YOUR_HOST` and `/path/to/dev-ai-desk`.
- Run `npm run scan` before you push. It must print no hits.
- Document any new config key in [docs/config.md](docs/config.md) and any new env name in `.env.example`.

## Public-safe check

- A pre-push hook reads every new commit of a push and refuses a private word, address, picture, key, code folder path or claude.ai link.
- Turn it on once per clone: `node scripts/public-safe.mjs --install`.
- The private words live outside the repo, in `~/.config/dev-desk/public-safe-words.txt` (or the file set by `git config publicsafe.words`). One expression a line.
- A refusal prints one line for each hit (commit, file, line, kind) and never the value.
- Never use `--no-verify` here. Never change files or merge on the GitHub page or by its API: the hook does not see that.

## Pull requests

- One change per pull request, with its tests.
- Say what changed and which tests prove it.
- Report security problems as described in [SECURITY.md](SECURITY.md), not in a public issue.
