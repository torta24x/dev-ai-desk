# Public access

The local listener must stay on `127.0.0.1` (see [SECURITY.md](../SECURITY.md)). It has no sign-in unless `signIn.enabled` is true (see [sign-in.md](sign-in.md)). To reach the desk from outside, turn on the public listener.

## Set up

1. Add a `public` block to `config.json`: `{ "port": 4781, "host": "127.0.0.1", "secureCookie": true, "sessionHours": 12 }`. Keys are in [config.md](config.md).
   Or on the Connectors page: add a Public URL with your https address and the port 4781, then start the desk again. It sets the host `127.0.0.1` and, for https, the secure cookie. What `config.json` says wins.
   - Without a port nothing is opened, and Test says "port missing".
   - The port is another one than the port of the desk. Has the desk itself 4781? Then take 4782. The same port, or one in use: the desk starts without the public listener and says so in one line.
2. Create sign-in passcodes for each user on the accounts page. Without a passcode nobody can sign in.
3. Put a reverse proxy or tunnel in front that adds https, and point it at the public port only. Never point it at the local port.
4. Run the server as a service. For Linux copy [the systemd example](../examples/systemd/dev-ai-desk.service.example), replace the placeholders and enable it.

The public listener ignores `x-desk-user`; the signed-in person comes from the session cookie.

With `signIn.enabled` true the public listener also follows the kinds of [sign-in.md](sign-in.md): an owner is an admin, any other person is a view user and changes nothing. Its sessions are then kept on the disk, so a new start of the desk signs nobody out.

## Forgot passcode

The sign-in page shows **Forgot passcode?** when `public.reset.command` names a program that sends the link, and the desk knows its own https address. The keys are in [config.md](config.md#the-reset-command), the steps for a person in [sign-in.md](sign-in.md#forgot-passcode).

- An ask and a reset must come from the desk's own page. Does the proxy or tunnel rewrite the Host? Then put the address that the browser shows in `public.origins`. Without it both answer `bad_origin`.
- It works the same with the sign-in on and off.

## Install as an app

From either address, this machine's own or the public one, the desk installs with its own icon and window.

- iPhone: open it in Safari, press Share, then Add to Home Screen.
- Android, and Chrome on a Mac: press Install. Safari on a Mac: File, then Add to Dock.
- The app opens on the Board and asks for the sign-in when nobody is signed in.
- An installed app belongs to one address. When the address changes, delete the icon and add it again from the new address.

## Keepers on the phone

The Machines tab has a Keepers block when `keepers` is in the config ([config.md](config.md#keepers)).

- An owner who is signed in types the desk passcode and presses Pause or Play. Each press asks for it again and is one line of the log.
- A press must come through https with `public.secureCookie`, from the desk's own page, as on Settings, Modules.
- A keeper with `phone: false` is paused on this machine only.
- Below 640 px each button is 44 px high, and the block needs no sideways scroll.

## On the Modules page

Two rows of Settings, Modules belong here.

- **Server**: the machines that the desk reaches by SSH. The row opens the list of Server connectors.
  - Test signs in to each server once and reads the file with the live commit, when one is given. It changes nothing there.
  - The key file must have no passphrase. The desk never asks for one and keeps none.
- **Public address**: the second listener of this page, and its Access gate.
  - The desk opens the listener when it starts. So Connect and Disconnect take effect at the next start, and the row says so.
  - After Disconnect the address stays open until you start the desk again. Close it now? Start the desk again now, or stop the tunnel.
  - What `config.json` says in `public` wins over the page.
  - Test asks `<address>/login`. With no address it asks the port on this machine. It shows that something answers, not who is behind it.

### A new install

- A public address does not open before the sign-in is on. The row then says "the sign-in is off" and "turn the sign-in on first".
- Do the steps of [sign-in.md](sign-in.md), start the desk again, then connect the public address.
- A start with `DESK_SIGNIN=off` counts as off: the public address stays closed.
- A desk from before the Modules page is not a new install: its public address works as before.
