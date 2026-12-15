# Public access

The local listener has no sign-in and must stay on `127.0.0.1` (see [SECURITY.md](../SECURITY.md)). To reach the desk from outside, turn on the public listener.

## Set up

1. Add a `public` block to `config.json`: `{ "port": 4781, "host": "127.0.0.1", "secureCookie": true, "sessionHours": 12 }`. Keys are in [config.md](config.md).
2. Create sign-in passcodes for each user on the accounts page. Without a passcode nobody can sign in.
3. Put a reverse proxy or tunnel in front that adds https, and point it at the public port only. Never point it at the local port.
4. Run the server as a service. For Linux copy [the systemd example](../examples/systemd/dev-ai-desk.service.example), replace the placeholders and enable it.

The public listener ignores `x-desk-user`; the signed-in person comes from the session cookie.
