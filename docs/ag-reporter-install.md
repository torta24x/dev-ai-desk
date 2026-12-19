# AG server reporter: install (T-0143)

The reporter shows the Tally dashboard agents of the AG server in Dev Desk Activity.
It sends only agent facts from one folder. The desk gets no login to the AG server.

## What it sends
- Sent: agent ids, project folder name, model, title and first ask line (100 characters, masked), state, times.
- Not sent: whole prompts, results, tool calls, files, tokens, system numbers.
- Windows user folders (C:\Users\<name>) become `~`.
- Only agents in the `--project` folder are sent.

## Before you start
- You need Node 18 or later on the AG server. Run `node --version` to check.
- You need the file `ag-reporter.mjs` (the `dist/ag-reporter.mjs` file of the dev-desk repo).
- You need the desk address:
  - Office LAN: `http://192.168.1.50:4800`. This works only after the desk owner opens the
    listener to the LAN (option A: `public.host` `0.0.0.0` plus a firewall rule that refuses 4800
    from outside the LAN). Today the listener answers only on QServer itself.
  - Other network: the desk's fixed public `https://` address. Plain `http` is refused unless the address is a LAN IP.
  - If Cloudflare Access protects that address, add an Access bypass for the path `/api/inbox/*`. Else Access stops the send.
- You need the Windows account that runs Claude (its `.claude\projects` folder is read). The task runs as that account.

## Steps
1. On the AG server, open PowerShell as administrator.
2. Copy `ag-reporter.mjs` to `C:\ProgramData\ag-reporter\`.
3. In the block below, set `$url` (the desk address) and `$user` (the account that runs Claude).
4. Paste the block and run it.
5. Send the 64-character hash it shows to the desk owner. Do not send `token.txt`.
6. The desk owner adds the hash to the desk config and restarts the desk (see "Desk side").
7. Open Dev Desk Activity. Look for the "Ag-server" chip.

```powershell
$url  = "http://192.168.1.50:4800"            # step 3: the desk address (LAN: only after option A)
$user = "$env:USERDOMAIN\$env:USERNAME"         # step 3: the account that runs Claude (DOMAIN\name)
$home2 = "C:\Users\$($user.Split('\')[-1])"    # that account's profile folder
$proj = "D:\Tally Dashboard - Test"             # the only folder that is sent
$dir  = "C:\ProgramData\ag-reporter"
$js   = "$dir\ag-reporter.mjs"
$tok  = "$dir\token.txt"
New-Item -ItemType Directory -Force $dir | Out-Null
if (-not (Test-Path $js)) { throw "Copy ag-reporter.mjs to $dir first (step 2)" }
# A new random token, made on this server. Only that account and administrators can read the file.
if (-not (Test-Path $tok)) {
  $b = New-Object byte[] 32
  [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b)
  [Convert]::ToBase64String($b).TrimEnd('=').Replace('+','-').Replace('/','_') | Set-Content -NoNewline -Encoding ascii $tok
  icacls $tok /inheritance:r /grant:r "$($user):(R,W)" "*S-1-5-32-544:(F)" | Out-Null
  if ($LASTEXITCODE -ne 0) { Remove-Item $tok; throw "Could not limit token.txt to $user" }
}
# Show what would be sent (nothing leaves the server).
node $js --print --project $proj --projects "$home2\.claude\projects"
# Start when Windows starts (no sign-in needed), with no window; restart after a stop.
$node = (Get-Command node).Source
$arg  = "`"$js`" --url $url --project `"$proj`" --projects `"$home2\.claude\projects`" --token-file `"$tok`""
$act  = New-ScheduledTaskAction -Execute $node -Argument $arg -WorkingDirectory $dir
$trg  = New-ScheduledTaskTrigger -AtStartup
$who  = New-ScheduledTaskPrincipal -UserId $user -LogonType S4U
$set  = New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1)
Register-ScheduledTask -TaskName "AG reporter" -Action $act -Trigger $trg -Principal $who -Settings $set -Force | Out-Null
Start-ScheduledTask -TaskName "AG reporter"
# Step 5: send this hash to the desk owner. It is not the token.
node $js --hash --token-file $tok
```

## Desk side (QServer)
- Add the hash to the desk config (`config.json`):
  `"inbox": { "tokenHashes": { "ag-server": "<the 64-character hash>" } }`
- Restart the desk. With no hash, the inbox door stays off (404).
- The config keeps only the hash. The token stays on the AG server.

## Check
- Activity shows the "Ag-server" chip with its agents.
- The chip shows "last seen ..." when no send arrived for 3 minutes.
- Task state: `Get-ScheduledTaskInfo -TaskName "AG reporter"`.

## Uninstall
```powershell
Unregister-ScheduledTask -TaskName "AG reporter" -Confirm:$false; Remove-Item -Recurse -Force "C:\ProgramData\ag-reporter"
```
- Then remove `"ag-server"` from `inbox.tokenHashes` in the desk config and restart the desk.
