# Reporter of a machine that the desk cannot reach: install (T-0143)

The reporter shows the agents of one folder on another machine in Dev Desk Activity.
It sends only agent facts from that folder. The desk gets no login to the other machine.

## What it sends
- Sent: agent ids, project folder name, model, title and first ask line (100 characters, masked), state, times.
- Not sent: whole prompts, results, tool calls, files, tokens, system numbers.
- Windows user folders (C:\Users\<name>) become `~`.
- Only agents in the `--project` folder are sent.

## Before you start
- You need Node 18 or later on the other machine. Run `node --version` to check.
- You need the file `ag-reporter.mjs` (the `dist/ag-reporter.mjs` file of this repo).
- You need the address of the public listener of the desk:
  - The desk's fixed `https://` address. Plain `http` is refused unless the address is a LAN IP.
  - LAN: the listener must be open to the LAN (`public.host`), with a firewall rule that refuses its port from outside the LAN.
  - If an access gate such as Cloudflare Access protects that address, add a bypass for the path `/api/inbox/*`. Else the gate stops the send.
- You need the account that runs Claude (its `.claude/projects` folder is read). The task runs as that account.
- Choose a machine name: a-z, 0-9 and `-`, 20 characters at most. Example: `build-box`.

## The start line

```
node ag-reporter.mjs --url https://YOUR-DESK --machine YOUR-MACHINE --project "YOUR-FOLDER" --token-file "set later"
```

- Put the file that holds the token in the place of `set later`. The token is never a command argument.
- The name can also come from the `DESK_REPORT_MACHINE` environment variable.
- With no name at all the reporter uses `ag-server`, the name of the copies installed before T-0425. An old start line works as before.

## Steps on Windows
1. On the other machine, open PowerShell as administrator.
2. Copy `ag-reporter.mjs` to `C:\ProgramData\ag-reporter\`.
3. In the block below, set `$url`, `$name`, `$proj` and `$user`.
4. Paste the block and run it.
5. Send the 64-character hash it shows to the desk owner. Do not send `token.txt`.
6. The desk owner adds the hash to the desk (see "Desk side").
7. Open Dev Desk Activity. Look for the chip with the name of the machine.

```powershell
$url  = "https://YOUR-DESK"                     # step 3: the desk address
$name = "YOUR-MACHINE"                          # step 3: the name of this machine on the desk
$proj = "YOUR-FOLDER"                           # step 3: the only folder that is sent
$user = "$env:USERDOMAIN\$env:USERNAME"         # step 3: the account that runs Claude (DOMAIN\name)
$home2 = "C:\Users\$($user.Split('\')[-1])"    # that account's profile folder
$dir  = "C:\ProgramData\ag-reporter"
$js   = "$dir\ag-reporter.mjs"
$tok  = "$dir\token.txt"
New-Item -ItemType Directory -Force $dir | Out-Null
if (-not (Test-Path $js)) { throw "Copy ag-reporter.mjs to $dir first (step 2)" }
# A new random token, made on this machine. Only that account and administrators can read the file.
if (-not (Test-Path $tok)) {
  $b = New-Object byte[] 32
  [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b)
  [Convert]::ToBase64String($b).TrimEnd('=').Replace('+','-').Replace('/','_') | Set-Content -NoNewline -Encoding ascii $tok
  icacls $tok /inheritance:r /grant:r "$($user):(R,W)" "*S-1-5-32-544:(F)" | Out-Null
  if ($LASTEXITCODE -ne 0) { Remove-Item $tok; throw "Could not limit token.txt to $user" }
}
# Show what would be sent (nothing leaves the machine).
node $js --print --machine $name --project $proj --projects "$home2\.claude\projects"
# Start when Windows starts (no sign-in needed), with no window; restart after a stop.
$node = (Get-Command node).Source
$arg  = "`"$js`" --url $url --machine $name --project `"$proj`" --projects `"$home2\.claude\projects`" --token-file `"$tok`""
$act  = New-ScheduledTaskAction -Execute $node -Argument $arg -WorkingDirectory $dir
$trg  = New-ScheduledTaskTrigger -AtStartup
$who  = New-ScheduledTaskPrincipal -UserId $user -LogonType S4U
$set  = New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1)
Register-ScheduledTask -TaskName "AG reporter" -Action $act -Trigger $trg -Principal $who -Settings $set -Force | Out-Null
Start-ScheduledTask -TaskName "AG reporter"
# Step 5: send this hash to the desk owner. It is not the token.
node $js --hash --token-file $tok
```

## Desk side
- Give the hash to the desk, in one of two ways:
  - Page: a Server connector with the machine name and the inbox token (sha256).
  - File: `"inbox": { "tokenHashes": { "YOUR-MACHINE": "<the 64-character hash>" } }` in `config.json`, then restart the desk.
- Connect the module "Other machines". When it is off, or when no machine has a hash, the inbox door answers 404.
- The desk keeps only the hash. The token stays on the other machine.

## Check
- Activity shows the chip of the machine with its agents.
- The chip shows "last seen ..." when no send arrived for 3 minutes.
- Task state: `Get-ScheduledTaskInfo -TaskName "AG reporter"`.

## Uninstall
```powershell
Unregister-ScheduledTask -TaskName "AG reporter" -Confirm:$false; Remove-Item -Recurse -Force "C:\ProgramData\ag-reporter"
```
- Then remove the machine from `inbox.tokenHashes` in the desk config (or its Server connector) and restart the desk.
