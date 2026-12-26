# Public access

The local listener must stay on `127.0.0.1` (see [SECURITY.md](../SECURITY.md)). It has no sign-in unless `signIn.enabled` is true (see [sign-in.md](sign-in.md)). To reach the desk from outside, turn on the public listener.

## Set up

1. Add a `public` block to `config.json`: `{ "port": 4781, "host": "127.0.0.1", "secureCookie": true, "sessionHours": 12 }`. Keys are in [config.md](config.md).
2. Create sign-in passcodes for each user on the accounts page. Without a passcode nobody can sign in.
3. Put a reverse proxy or tunnel in front that adds https, and point it at the public port only. Never point it at the local port.
4. Run the server as a service. For Linux copy [the systemd example](../examples/systemd/dev-ai-desk.service.example), replace the placeholders and enable it.

The public listener ignores `x-desk-user`; the signed-in person comes from the session cookie.

With `signIn.enabled` true the public listener also follows the kinds of [sign-in.md](sign-in.md): an owner is an admin, any other person is a view user and changes nothing. Its sessions are then kept on the disk, so a new start of the desk signs nobody out.
