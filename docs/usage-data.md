# Usage data

What NTS Desktop sends from version 0.9.0, and what it never does. Anything not
listed here is not collected.

There are two parts, each with its own switch in Settings.

## 1. Anonymous counts (on by default)

Nothing here identifies a person or a computer. There is no ID of any kind, so
two reports from the same computer cannot be linked.

`POST /v1/day`, at most once per UTC day:

| Field | Example | Meaning |
| --- | --- | --- |
| `day` | `2027-01-14` | UTC date |
| `version` | `0.9.0` | App version |
| `platform` | `win32`, `darwin` | |
| `arch` | `x64`, `arm64` | |
| `system` | `11`, `15.2` | Major system version |
| `source` | `github`, `store` | Where this copy was installed from |
| `firstEver` | `true` | First report since installing. Never true for a copy that was installed before 0.9.0 |
| `firstOfWeek` | `false` | First report this ISO week |
| `firstOfMonth` | `false` | First report this month |

The app works out the last three itself, so daily, weekly and monthly users can
be counted without an ID.

`POST /v1/problem`, when something breaks:

| Field | Example | Meaning |
| --- | --- | --- |
| `day`, `version`, `platform`, `arch`, `system` | | As above |
| `kind` | `crash`, `hang`, `error`, `update-ok`, `update-failed` | |
| `area` | `renderer`, `main`, `live`, `recording`, `cast`, `update` | |
| `message` | `TypeError: x is undefined` | Up to 300 characters, with file paths, addresses and anything quoted removed |
| `where` | `index-U_O6k8OG.js:44:1201` | File and position inside the built app |

## 2. Detailed usage (off unless you say yes)

Asked once, on first launch. Nothing at all is sent until that question has been
on screen. `install` is a random ID made on your computer. It
is not tied to your name or an account. Turning this off deletes it.

`POST /v1/events`:

```json
{
  "install": "random-uuid",
  "version": "0.9.0", "platform": "win32", "arch": "x64", "system": "11",
  "events": [
    { "time": "2027-01-14T09:12:03Z", "hour": 20, "weekday": 4,
      "kind": "use", "name": "sleep-timer", "seconds": null, "value": null }
  ]
}
```

`time` is UTC. `hour` (0 to 23) and `weekday` (1 is Monday) are local, for
working out when people listen.

| `kind` | `name` | `seconds` | `value` |
| --- | --- | --- | --- |
| `session` | `open`, `close` | Length, on `close` | |
| `view` | A screen, listed below | Time on screen | |
| `use` | A feature, listed below | | |
| `listen` | `live-1`, `live-2`, `mixtape`, `recording` | Time heard | `local` or `cast` |
| `start` | `live`, `mixtape`, `recording` | Time from click to sound | `ok` or `failed` |
| `trouble` | `dropout`, `offline`, `stalled` | How long it lasted | `live`, `mixtape` or `recording` |
| `search` | `results`, `empty` | | |
| `setting` | The setting | | `on`, `off` or the choice, once a day |
| `milestone` | `opened`, `first-play`, `first-recording`, `first-favourite`, `second-day` | Time since first open | |

Screens: `home`, `schedule`, `explore`, `mixtapes`, `episode`, `show`,
`search`, `collections`, `favourites`, `history`, `moments`, `queue`, `settings`, `help`,
`mini-player`.

Settings: `live-delivery`, `mixtape-format`, `output-device` (only whether it is
the default), `follow-alert`, `auto-update`, `play-on-open`, `open-at-login`,
`keep-going`, `moment-key`.

Features: `play-live`, `play-mixtape`, `play-recording`, `seek`, `skip`,
`volume`, `mute`, `mini-player`, `sleep-timer`, `cast`, `output-device`,
`full-screen`, `tracklist-copy`, `open-source-link`,
`search`, `filter`, `tag`, `favourite`, `follow`, `follow-alert`, `resume`,
`moment-save`, `moment-open`, `similar`, `show-page`, `collection`, `queue-add`,
`queue-play`, `open-at-login`, `shortcut`, `media-key`,
`tray`, `report-bug`, `history-clear`, `update-install`, `play-from-start`,
`keep-going`.

`time`, `hour` and `weekday` are when something ended, for anything with a length.
Listening is reported every ten minutes while it lasts, and time the computer
spends asleep is left out. Milestones are only sent by copies first installed at
0.9.0 or later. Copies run from the source code send nothing.

A computer counts as active on a day if its window was opened or something was
played. Sitting in the tray with nothing playing does not count.

`POST /v1/forget` with `{ "install": "random-uuid" }` deletes everything sent
under that ID. The app calls it when detailed usage is turned off, and keeps
trying if it is offline at the time.

## Never collected

- What you search for
- Which shows, artists or tracks you play, save or follow
- Your name, email, location or IP address
- Anything from outside the app
