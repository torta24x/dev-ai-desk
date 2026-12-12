# Security

## The local listener trusts the user header

The main listener reads the signed-in person from the `x-desk-user` request header and does not check a password. It is meant for the machine you work on.

- Bind it to `127.0.0.1` only (`host` in `config.json`, the default).
- Never expose it with a port forward, a reverse proxy or a tunnel.
- For access from outside, use the public listener (`public` in `config.json`). It ignores the header and requires sign-in. See [docs/public-access.md](docs/public-access.md).

## Secrets

- `config.json`, `.env`, `data/` and the SQLite files hold your data and must never be committed. `.gitignore` lists them and `npm run scan` flags them.
- The remote reporter masks emails and token-like strings before it sends a snapshot, but review what your agents print.

## Reporting a vulnerability

Open a private security advisory on the repository host. Do not post details in a public issue. Include the version, the steps to reproduce and the impact. We will acknowledge the report and agree a fix and a disclosure date with you.
