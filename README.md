# Dev Desk

One manager agent, one ticket board, every repo.

- `src/store.mjs` ticket store and every rule (SQLite file in `data/`, built into Node 22, no packages to install)
- `src/server.mjs` HTTP API and the board page, binds 127.0.0.1 only
- `src/cli.mjs` the `desk` command the manager agent uses
- `public/index.html` the board
- `manager/CLAUDE.md` the manager's rules
- `config.json` users, owners, agent cap, model names, port (copy of `config.example.json`, not in git)

Run: `npm start`. Test: `npm test`. Reach from another machine through an SSH tunnel: `ssh -L 4780:127.0.0.1:4780 Qserver_IP`.
