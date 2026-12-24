<img src="./logos/logo.png" width="120" height="120" alt="NTS" />

# NTS Desktop

An unofficial desktop player for [NTS Radio](https://www.nts.live/), built for
uninterrupted background listening on Windows and macOS.

Not affiliated with, endorsed by, or supported by NTS. Please do not report bugs
in this app to them.

<img src="./docs/screenshot.png" alt="The Live page, with both channels and the player along the bottom" />

## Download

Take the file for your machine from the
**[latest release](https://github.com/nicholaspjm/nts-desktop/releases/latest)**:

| File | For |
| --- | --- |
| `NTS-Desktop-Windows.exe` | Windows |
| `NTS-Desktop-Mac-Apple-Silicon.dmg` | Macs with an M1, M2, M3 or M4 chip |
| `NTS-Desktop-Mac-Intel.dmg` | Older Macs with an Intel chip |

Macs need macOS 13 or newer. Not sure which Mac you have? Click the Apple menu, then **About This Mac**. If
the Chip line says Apple M-anything, take the Apple Silicon one.

### Windows

Run the `.exe`. Windows shows a blue "Windows protected your PC" box because
the app is not code signed: click **More info**, then **Run anyway**. It installs
for your user only and never asks for an administrator password, then appears in
the Start Menu and Windows search as **NTS Desktop**.

### macOS

Open the `.dmg` and drag **NTS Desktop** to Applications, then open it. That is
the whole thing. The app is signed and notarised by Apple, so it launches like
anything else, with no warning and no Terminal.

Versions before 0.7.1 were not notarised and needed a command run against them
first. If you followed those instructions before, you can forget them.

### Updates

From 0.9.0 the app updates itself. A new version downloads in the background and
goes in the next time you quit, so it never interrupts what is playing. You can
turn that off in Settings. Coming from an older version, download it once more
by hand.

### Building it yourself

Requires [Node](https://nodejs.org/) 22.12 or newer. A plain
clone needs nothing but git.

```
git clone https://github.com/nicholaspjm/nts-desktop.git
cd nts-desktop
npx pnpm@10 install
npx pnpm@10 start
```

To produce an installer into `bundle/` for the machine you are on:

```
npx pnpm@10 exec electron-builder build --win --publish=never
npx pnpm@10 exec electron-builder build --mac --publish=never
```

Each platform's installer has to be built on that platform. Pushing a `v*.*.*`
tag runs the tests, builds both in CI and puts them on a draft release, along
with the files installed copies update from. Those are then downloaded again and
checked. Nobody sees the release until the draft is published by hand.

### Signing, for whoever maintains this

A build with no credentials is ad-hoc signed, which is enough to launch but
makes macOS warn on first open. To sign and notarise properly, set these as
repository secrets under Settings, Secrets and variables, Actions:

| Secret | What it is | Where it comes from |
| --- | --- | --- |
| `MAC_CERT_P12` | Developer ID Application certificate, base64 | exported from Keychain Access |
| `MAC_CERT_PASSWORD` | the password set when exporting it | chosen at export time |
| `APPLE_API_KEY` | App Store Connect key file, base64 | App Store Connect, Integrations, Keys |
| `APPLE_API_KEY_ID` | that key's ID | shown next to the key |
| `APPLE_API_ISSUER` | the issuer ID | shown above the key list |

All five are optional and the build degrades rather than failing: without the
certificate it signs ad-hoc, and without the key it skips notarisation. A fork
with no secrets set still produces working installers, they just warn on first
launch.

Every release build verifies itself afterwards, reading the signing authority
back off the packaged app and asking Gatekeeper what it makes of the result. A
signed-but-unnotarised app is indistinguishable from a notarised one inside the
build, and only the second kind opens without a warning. With a certificate set,
a build that is not notarised stops the release.

The certificate expires on 23 January 2028. Builds notarised before then keep
working afterwards, because the timestamp outlives the certificate, but new ones
will need a fresh one.

The Windows build is separate and still unsigned. Silencing SmartScreen needs
its own code-signing certificate, which is a different purchase.

## Origin

This is a fork of **[romeovs/nts-desktop](https://github.com/romeovs/nts-desktop)**
by Romeo Van Snick, MIT licensed. That project is a macOS menubar app, and this
fork began as a Windows port of it.

It has since diverged substantially: the menubar popup became a full window, and
live channels, Infinite Mixtapes, the schedule, archive search and playback,
stream diagnostics and output device selection were added. The original author's
work is the foundation, and the MIT licence and copyright are retained in
[LICENSE](./LICENSE).

## What it does

**Keeps playing.** The NTS streams are plain continuous connections, so when one
drops the audio just stops, often without the browser raising an error. A
watchdog notices by watching playback position rather than waiting for an error,
reconnects with a backoff, and resets the moment audio returns. HLS is the
default because it buffers around a minute against the direct stream's two
seconds, so a stutter has to last a long time to be audible. Both are the same
256kbps audio, from different addresses, so if one is silent for a minute the other
is tried. Playback continues at full quality while minimised.

**Listening**

- Both live channels, with artwork, times, location, description and tags
- From the start: tune in late to a repeat and play it from the top
- All Infinite Mixtapes, with AAC where NTS publishes it
- The full 18 slot schedule for both channels. Click a show to open it, and play
  it if it is a repeat
- Archive search and playback, including pasting an `nts.live` show link
- Show detail before you play, listening history, and Open on NTS
- Every episode of a show on one page, similar episodes under each one, tags that
  open Explore, and NTS's own picks and latest additions
- Settings and Help at the foot of the sidebar
- Media keys, which skip 30 seconds in a recording, a sleep timer that fades out, and output device selection, which
  reaches recorded shows as well as the live channels. Those play inside
  SoundCloud's or Mixcloud's own frame, which no page can route, so the main
  process does it instead. Chromium hides output device names from a frame that
  does not hold microphone permission, and a name that cannot be read cannot be
  routed to, so those two frames are granted it. Nothing can record: every
  capture request is refused, and there is no camera or microphone feature in
  the app at all. See `app/frame-audio.ts`
- A mini player, the small window this project started as, from the button next
  to the menu or by pressing N
- The tray or menu bar icon plays, stops, changes channel and saves the moment
- Keyboard throughout: space plays, 1 and 2 pick a channel, M mutes, F fills the
  screen, S saves the moment, Escape backs out, and + and - or the arrows set the
  volume
- Chromecast, from its own button at the top of the window. The device fetches the
  stream itself rather than being fed audio from here, so nothing is re-encoded
  and playback carries on once the laptop is shut. Volume and mute are sent to
  the device, and the app keeps watching it and reloads the stream if it stalls.
  Archive shows cannot be cast: they play through embedded players rather than
  the stream, so there is nothing to hand over

  Devices are looked for only when that button is opened, never at launch. The
  first time you open it, Windows will ask whether to allow the app through the
  firewall, because finding devices means listening on the local network. Say
  yes or no devices will appear

**Your library**

- Follow a show to be told when it comes on air, and to see its new episodes on
  the front page
- Save episodes, and line up recordings to play one after another
- Keep going: the loop in the bar plays a similar show when a recording ends. Off
  until you turn it on
- Recordings pick up where you left them
- Moments: press S during anything good, and the show and time are kept so you
  can find it again. Ctrl+Alt+Shift+M (Cmd+Option+Shift+M on a Mac) does the same
  from any other app

All of it is stored on your computer. There is no account and nothing is synced.

**Stream diagnostics**

- Bitrate, codec, sample rate and channel mode decoded from the audio itself
  rather than taken on trust from the server's headers, with both shown side by
  side so a misreporting server is visible
- A warning when the stream's sample rate does not match your output device
- A buffer graph marking every stall and reconnect

**The window**

- No OS title bar or menu strip, a full screen now playing view, and station
  switching from the bottom bar
- Automatic updates, a crash log, and problem reports with your version and system
  already filled in
- Can open when the computer starts, and play the last channel by itself
- Opens at the size and place you left it
- Notarised on macOS, so it opens with no warning. Installs per user on Windows,
  with no administrator password

Live tracklists are an NTS Supporter feature, so the app does not include them.
There is no equaliser: analysing audio in the browser requires the stream to be
requested in a mode the redirect does not permit, which stops playback outright.

## Usage data

Two things, each with its own switch in Settings:

- **Anonymous counts**, on unless you turn them off: that a copy of the app was
  used that day, its version and system, and what went wrong if it crashed.
  There is no ID of any kind.
- **Which features you use, and when**, off unless you say yes. You are asked
  once. Turning it off again deletes what was sent.

It never sends what you play, save, follow or search for, and nothing about who
or where you are. Every field is listed in
[docs/usage-data.md](./docs/usage-data.md), and the full
[privacy policy](./docs/privacy.md) covers everything else.

## How this app gets its data

NTS publishes no public API documentation. Everything here uses the same
endpoints the nts.live website calls from an ordinary browser session, found by
watching the site's own network requests. That makes it undocumented rather than
private, and it can change without notice.

Every request is one the website itself makes, using no authentication. Audio is
streamed for listening exactly as the site does: nothing is recorded, cached to
disk, re-hosted or downloaded. Titles, descriptions and artwork are shown as NTS
serves them and stay theirs.

| Purpose | Endpoint |
| --- | --- |
| Live now and schedule | `www.nts.live/api/v2/live` |
| Infinite Mixtapes | `www.nts.live/api/v2/mixtapes` |
| Archive search | `www.nts.live/api/v2/search` |
| A single archive show | `www.nts.live/api/v2/shows/…` |
| Similar episodes, picks and new additions | `www.nts.live/api/v2/shows/…/similar`, `www.nts.live/api/v2/collections/…` |
| Audio | `stream-relay-geo.ntslive.net`, `stream-mixtape-geo.ntslive.net`, and the `radiomast.io` CDN they redirect to |

### Why there is no live track title from the stream

Worth writing down, because the stream looks like it should carry one. The live
channels and the mixtapes do offer an ICY metadata channel: they answer
`Icy-MetaData: 1` with `icy-metaint: 16384`, and the CDN even lists that header
in `Access-Control-Expose-Headers`, so the app could read it without anything
special.

It is empty. Every block is `StreamTitle='';json='{}';`, and four minutes of
listening to channel 1 produced no populated block at all. The mixtapes are the
same. So the channel is there and NTS simply do not put anything in it, which is
theirs to decide. The HLS variant carries nothing either, being plain MP3
segments under standard tags, and the CDN is Rocket Streaming Audio Server
rather than Icecast, so there is no `status-json.xsl` to ask.

The ICY response headers are used, for the bitrate, sample rate and station name
shown in the stream details. The app asks for `Icy-MetaData: 0` when probing, so
metadata cannot land in the middle of the audio frames it is decoding.

The headers do name an origin server behind the CDN. The app does not touch it
and should not: it would take traffic off the CDN NTS pay for and put it on the
machine feeding it.

## Licence

MIT, inherited from the upstream project. See [LICENSE](./LICENSE).

### Third party

Playback of the buffered live streams and the AAC mixtapes uses
[hls.js](https://github.com/video-dev/hls.js), Apache-2.0 licensed, which is
bundled into the installers. The remaining dependencies are listed in
`package.json`.
