# Window sizes and card places

Each person can set the size of a window and the place of a card. The desk keeps these on the server,
so the same person sees the same layout in each browser and at both addresses (local and public).

## What is saved, for whom, where

- One record for each person: `rev` (a counter) and `pages`.
- `pages` = tab, then window or card, then one value: a number (a size), or `{ x, y, w, h }` (a card place, in grid cells).
- A person reads and writes only their own record. The desk uses the name it checked (the session on the
  public address, `x-desk-user` on the local one). A name in the body is ignored. Agents have no layout.
- File: `layout.sqlite` in the data folder of the board, table `layouts`. Only the user who runs the desk can read it.
- To put back one window, press its handle two times. To put back all pages, press Settings, "Reset layout of all pages".
- If the file cannot be opened, or cannot be closed to other users, the desk runs without it and says so once in its log.

## The route: /api/layout

`GET` answers 200, for example:

```json
{ "who": "Ann", "rev": 3, "pages": { "system": { "usage": { "x": 0, "y": 0, "w": 6, "h": 6 } }, "desk": { "drawer": 520 } } }
```

Nothing saved: `rev` is 0 and `pages` is `{}`.

`POST` takes `content-type: application/json` and one of these bodies. It answers 200 with the whole new record; `rev` goes up by 1.

| Body | Effect |
|---|---|
| `{ "tab": "desk", "set": { "drawer": 520, "list": null } }` | Saves `drawer`, removes `list`, keeps all others |
| `{ "tab": "desk", "reset": true }` | Removes that tab |
| `{ "reset": "all" }` | Removes all tabs; `rev` still goes up |

Two open pages that change different windows both keep their change. For the same window, the last write wins.

## Refusals

A refusal changes nothing in the record.

| Status | Code | Cause |
|---|---|---|
| 400 | `bad_layout` | Unknown body, name or value, or too many tabs or windows |
| 400 | `bad_json` | The body is not JSON |
| 401 | `not_signed_in` | Public address, no session |
| 403 | `unknown_user`, `person_only` | The name is not on the user list, or is an agent |
| 403 | `bad_origin` | Another site sent it, or the content type is not JSON |
| 403 | `bad_host` | Local address: the request names another host or origin |
| 404 | `not_found` | Another method, or this board has no layout file open |
| 413 | `too_big` | The body or the record is too large |
| 429 | `rate_limited` | Too many changes in one minute |

## Limits

- Names of tabs and windows: 1 to 64 of `A-Z a-z 0-9 space : . _ -`. Words that each JavaScript object has, such as `constructor`, are refused.
- 24 tabs for each person, 64 windows for each tab.
- A size is a finite number. `x`, `y`, `w` and `h` are whole numbers from 0 to 500.
- Body: 65536 characters. Record: 32768 characters.
- 60 `POST` requests in one minute for each person. A refused body also counts.

## Delete one person's layout

The person can use the reset button on the page. To delete the record on the server:

```bash
sqlite3 <data folder>/layout.sqlite "DELETE FROM layouts WHERE user = 'Ann'"
```

The browser also keeps a copy, under `desk-layout:Ann` in its local storage. Delete that too, or an open page can show it again.
To delete all layouts, stop the desk, delete `layout.sqlite`, and start the desk.
