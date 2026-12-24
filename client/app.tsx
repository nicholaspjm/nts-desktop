import classnames from "classnames"
import {
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react"

import "./global.css"

import { isQueued, placeIn } from "~/lib/library"
import { hlsStreams, streams } from "~/lib/stream"
import type { Tag } from "~/lib/tags"
import type { Command, Transport } from "~/lib/transport"

import { electron } from "./electron"
import {
	setCastVolume,
	startCast,
	stopCast,
	useCastDevices,
	useCastState,
} from "./lib/cast"
import { useHistory, useMediaKeys, useSleepTimer, useUpdate } from "./lib/controls"
import { useDelivery } from "./lib/delivery"
import { showAlias } from "./lib/episodes"
import { type ExploreFilters, useExplore, useTaxonomy } from "./lib/explore"
import { useFollowAlerts } from "./lib/follow"
import { useGiveUp } from "./lib/give-up"
import { useLibrary } from "./lib/library"
import { useLiveInfo } from "./lib/live"
import { useMixtapes } from "./lib/mixtapes"
import { momentFrom, startOf } from "./lib/moments"
import { describe } from "./lib/now-playing"
import { useAudioOutput, useAudioOutputs, useReconcileOutput } from "./lib/outputs"
import { type LibraryTab, type Page, backLabel, usePages } from "./lib/pages"
import { useRememberPlace } from "./lib/places"
import { type PlayerStatus, sameRecording, usePlayback } from "./lib/playback"
import { type Preferences, usePreferences } from "./lib/preferences"
import { useQueue } from "./lib/queue"
import { type SortOrder, useSearch } from "./lib/search"
import { isEpisode, showURL, useShows } from "./lib/shows"
import {
	useOutputSampleRate,
	useStreamHealth,
	useStreamInfo,
} from "./lib/stream-info"
import {
	reportProblem,
	useListeningUsage,
	useSettingsUsage,
	useViewUsage,
	used,
} from "./lib/usage"
import { useEvent } from "./lib/use-event"
import { useKeydown } from "./lib/use-keydown"
import { useOffline } from "./lib/use-offline"
import { useShown } from "./lib/use-shown"

import { useMetadata } from "./metadata"

import type { ShowInfo as ArchiveShow } from "../app/show"
import { Help } from "./help"
import { Mixcloud } from "./mixcloud"
import { Notifications, notify } from "./notifications"
import { Offline } from "./offline"
import { Player } from "./player"
import { NowPlayingBar } from "./shell/bar"
import { FullScreen } from "./shell/full-screen"
import { MiniPlayer } from "./shell/mini-player"
import { Nav } from "./shell/nav"
import { type MenuAction, type WindowAction, sameSource } from "./shell/shared"
import { TitleBar } from "./shell/title-bar"
import { UsageNote } from "./shell/usage-note"
import { Soundcloud } from "./soundcloud"
import { Splash } from "./splash"
import { ArchiveView } from "./views/episode"
import { type ExploreTab, ExploreView } from "./views/explore"
import { CarryOn, LibraryView, NewEpisodes } from "./views/library"
import { LiveView } from "./views/live"
import { MixtapeDetail, MixtapesView } from "./views/mixtapes"
import { ScheduleView } from "./views/schedule"
import { SearchView } from "./views/search"
import { SettingsView } from "./views/settings"
import { ShowPageView } from "./views/show"

import css from "./shell.module.css"

/**
 * The plain MP3 equivalent of a live HLS URL.
 *
 * Handed to a Cast device as a second chance: if a receiver refuses HLS with
 * MP3 segments, an ordinary MP3 stream over HTTP is the most universally
 * supported thing it can be given, so the refusal need not be a dead end.
 */
function directFallback(
	url: string,
): { url: string; contentType: string } | undefined {
	for (const id of [1, 2] as const) {
		if (url === hlsStreams[id]) {
			return { url: streams[id], contentType: "audio/mpeg" }
		}
	}
	return undefined
}

// NTS hosts its recordings with other people, and each has its own player.
const EMBEDS = { mixcloud: Mixcloud, soundcloud: Soundcloud }

export function App() {
	return (
		<>
			<NTS />
			<Notifications />
		</>
	)
}

export function NTS() {
	const pages = usePages()
	const { page, open, jump, back } = pages
	const { view } = page

	const [libraryTab, setLibraryTab] = useState<LibraryTab>("favourites")

	// The last episode opened, so the sidebar has a way back to it.
	const [lastEpisode, setLastEpisode] = useState<string | null>(null)

	// Opening a show only changes what is on screen. Nothing about playback is
	// touched: whatever was playing keeps playing until something is actually
	// asked to start, which is what lets you read one show while hearing another.
	const { show, failed, lookUp } = useShows(page, function (url) {
		if (!isEpisode(url)) {
			open({ view: "show", alias: showAlias(url) })
			return
		}
		setLastEpisode(url)
		open({ view: "episode", url })
	})

	const { library, updateLibrary } = useLibrary()
	const latestLibrary = useRef(library)
	latestLibrary.current = library

	const playback = usePlayback()
	const { active, recording, playing, play, stop, toggle, seek } = playback
	const { toggleChannel } = playback

	const [isShowingHelp, setIsShowingHelp] = useState(false)
	const [isFullScreen, setIsFullScreen] = useState(false)
	const [audioEl, setAudioEl] = useState<HTMLAudioElement | null>(null)
	const [detailedStream, setDetailedStream] = useState(false)
	const [query, setQuery] = useState("")
	const [muted, setMuted] = useState(false)
	const [sortOrder, setSortOrder] = useState<SortOrder>("relevance")
	// Which mixtape is being looked at, as distinct from which is playing.
	const [openMixtape, setOpenMixtape] = useState<string | null>(null)
	// Bumped to re-read history after something is played or cleared.
	const [historyKey, setHistoryKey] = useState(0)
	// Multiplier applied over the stored volume during a sleep fade, so the
	// user's chosen level is never overwritten.
	const [fade, setFade] = useState(1)

	const { preferences, updatePreferences } = usePreferences()
	const isOffline = useOffline()
	const live = useLiveInfo({ skip: isOffline })
	const mix = useMixtapes(isOffline)

	const channel = active?.kind === "channel" ? active.id : null
	const recorded = recording?.show ?? null
	const audible = recording?.audible ?? false

	// Carries on from where a recording was left, unless told where to start.
	const { playRecording } = playback
	const playShow = useCallback(
		function (show: ArchiveShow, from?: number) {
			const place = placeIn(latestLibrary.current, show.url)
			const loaded = sameRecording(show, recorded)
			if (from === undefined && !loaded && place > 0) {
				used("resume")
			}
			// Playing it now is the turn it was waiting for.
			updateLibrary((lib) =>
				isQueued(lib, show.url)
					? { ...lib, queue: lib.queue.filter((e) => e.url !== show.url) }
					: lib,
			)
			playRecording(show, from ?? (loaded ? undefined : place || undefined))
		},
		[playRecording, recorded, updateLibrary],
	)

	const queue = useQueue(
		{ active, recorded, run: recording?.run ?? 0, playing, audible },
		lookUp,
		playShow,
		preferences.keepGoing,
	)
	useRememberPlace(recording)

	// Steady, because the embedded players are rebuilt when a handler changes.
	const { onEnd } = playback
	const { ending } = queue
	const endRecording = useCallback(
		function () {
			ending()
			onEnd()
		},
		[ending, onEnd],
	)

	useGiveUp(recording, playback.recordingWanted, isOffline, function () {
		notify({ message: "That recording would not play", type: "error" })
		queue.failed()
		playback.onFail()
	})

	const openEpisode = useCallback(function (url: string) {
		electron.send("open-url", url)
	}, [])
	const openShowPage = useCallback(
		function (alias: string) {
			used("show-page")
			open({ view: "show", alias })
		},
		[open],
	)
	const openExternal = useCallback(function (url: string) {
		electron.send("open-external", url)
	}, [])

	/** Plays an episode that is only known by its address so far. */
	const playFrom = useCallback(
		async function (url: string, from: number) {
			const found = await lookUp(url).catch(() => null)
			if (!found) {
				notify({ message: "That show could not be loaded", type: "error" })
			} else if (!found.source) {
				notify({ message: "NTS has not added a recording of this show yet" })
			} else {
				playShow(found, from)
			}
		},
		[lookUp, playShow],
	)

	const mixtape = useMemo(
		function () {
			if (active?.kind !== "mixtape") {
				return null
			}
			return mix.data.find((m) => m.alias === active.alias) ?? null
		},
		[active, mix.data],
	)

	// Deliberately not persisted. Reopening the app and having it silently seize
	// a speaker in another room would be a surprise, and remembering the choice
	// would also mean running device discovery at every launch.
	const [castTarget, setCastTarget] = useState<string | null>(null)

	// "Armed" is a device having been chosen; "casting" is a device actually
	// holding the stream. They are not the same, and conflating them made every
	// indicator claim a cast was happening when nothing had been handed over.
	const armed = castTarget !== null

	const delivery = useDelivery(
		channel,
		preferences.liveDelivery,
		playback.stream,
		isOffline || armed,
	)

	// The URL handed to the single <Player>. Switching this reconnects.
	const src = useMemo(
		function () {
			if (!active) {
				return null
			}
			if (active.kind === "channel") {
				// HLS by default: it buffers tens of seconds instead of two, which is
				// what keeps a network stutter from being audible.
				return delivery === "direct" ? streams[active.id] : hlsStreams[active.id]
			}
			if (!mixtape) {
				return null
			}
			// Fall back to the direct MP3 if this mixtape has no AAC variant.
			if (preferences.mixtapeFormat === "aac" && mixtape.streamAac) {
				return mixtape.streamAac
			}
			return mixtape.stream
		},
		[active, mixtape, preferences.mixtapeFormat, delivery],
	)

	const setVolume = useCallback(
		function (volume: number) {
			used("volume")
			updatePreferences((prefs) => ({ ...prefs, volume }))
		},
		[updatePreferences],
	)

	const nudgeVolume = useCallback(
		function (delta: number) {
			used("volume")
			updatePreferences((prefs) => ({
				...prefs,
				volume: clamp(0, 1, prefs.volume + delta),
			}))
		},
		[updatePreferences],
	)

	useMediaKeys(
		playing,
		toggle,
		stop,
		playback.onRecording && recording
			? { position: recording.position, duration: recording.duration, seek }
			: null,
	)

	// The gap between two queued recordings counts as playing, or the timer would
	// be dropped at the end of the first and the rest would run all night.
	const sleep = useSleepTimer(
		playing || queue.moving,
		function () {
			queue.cancel()
			stop()
		},
		setFade,
	)

	const history = useHistory(historyKey)
	const update = useUpdate()

	// Record what is playing, once it is actually playing.
	useEffect(
		function () {
			if (!active) {
				return
			}
			if (active.kind === "mixtape") {
				if (!mixtape) {
					return
				}
				electron.send("history-add", {
					name: mixtape.title,
					kind: "mixtape",
					detail: mixtape.subtitle,
				})
			} else {
				const info = active.id === 1 ? live.data?.channel1 : live.data?.channel2
				if (!info) {
					return
				}
				electron.send("history-add", {
					name: info.now.name,
					kind: "channel",
					detail: info.now.location
						? `NTS ${active.id} · ${info.now.location}`
						: `NTS ${active.id}`,
				})
			}
		},
		[active, mixtape, live.data],
	)

	// A recording counts once it can be heard. It used to be written down when its
	// page was opened, which filled the list with shows nobody had played.
	useEffect(
		function () {
			if (!audible || !recorded) {
				return
			}
			electron.send("history-add", {
				name: recorded.name,
				kind: "archive",
				url: recorded.url,
			})
		},
		[audible, recorded],
	)

	// Re-read when the list has actually changed, rather than when something was
	// merely asked for. This used to bump the key straight after sending, which
	// reads the file back before the main process has written to it, and it never
	// fired at all for an archive show: those are recorded in the main process
	// and never touch `active`, so the effect above returns before reaching it.
	// That is why four mixes played in a row landed on disk and not on screen.
	useEvent("history-changed", function () {
		setHistoryKey((k) => k + 1)
	})

	// Drives the tray icon in the main process.
	useEffect(
		function () {
			electron.send("playing", channel ?? (active ? "mixtape" : null))
		},
		[channel, active],
	)

	useKeydown(" ", toggle, [toggle])
	useKeydown("1", () => toggleChannel(1), [toggleChannel])
	useKeydown("2", () => toggleChannel(2), [toggleChannel])
	useKeydown("?", () => setIsShowingHelp((x) => !x))
	useKeydown("+", () => nudgeVolume(0.1), [nudgeVolume])
	useKeydown("-", () => nudgeVolume(-0.1), [nudgeVolume])
	useKeydown("ArrowUp", () => nudgeVolume(0.1), [nudgeVolume])
	useKeydown("ArrowDown", () => nudgeVolume(-0.1), [nudgeVolume])

	// Opens the episode currently on air, falling back to the show's own page if
	// the API has not given this broadcast an episode alias yet.
	const openOnNTS = useCallback(
		function (id: 1 | 2) {
			const info = id === 1 ? live.data?.channel1 : live.data?.channel2
			const show = info?.now
			if (!show?.showAlias) {
				return
			}
			const url = show.episodeAlias
				? `https://www.nts.live/shows/${show.showAlias}/episodes/${show.episodeAlias}`
				: `https://www.nts.live/shows/${show.showAlias}`
			electron.send("open-external", url)
		},
		[live.data],
	)

	const handleMenu = useCallback(function (action: MenuAction) {
		electron.send(action)
	}, [])

	// The window is the thing being changed, so this goes down the window
	// channel rather than being treated as an ordinary menu command.
	// The main process owns whether the window is small, since it is the thing
	// doing the resizing. This just follows.
	const [mini, setMini] = useState(false)
	useEffect(function () {
		return electron.addListener("mini", function (_evt: Event, on: boolean) {
			setMini(on)
		})
	}, [])

	const toggleMini = useCallback(function () {
		used("mini-player")
		electron.send("window", "mini")
	}, [])

	const toggleMute = useCallback(function () {
		used("mute")
		setMuted((x) => !x)
	}, [])
	const openFullScreen = useCallback(function () {
		used("full-screen")
		setIsFullScreen(true)
	}, [])

	useKeydown("m", toggleMute, [toggleMute])
	useKeydown("f", () => (isFullScreen ? setIsFullScreen(false) : openFullScreen()), [
		isFullScreen,
		openFullScreen,
	])
	useKeydown("n", toggleMini, [toggleMini])

	// One way back out of every mode, in the order they sit on top of each
	// other. The shell is hidden behind the mini player, so anything open in it
	// is unreachable until that closes.
	useKeydown(
		"Escape",
		function () {
			if (mini) {
				toggleMini()
				return
			}
			if (isShowingHelp) {
				setIsShowingHelp(false)
				return
			}
			if (isFullScreen) {
				setIsFullScreen(false)
			}
		},
		[mini, isShowingHelp, isFullScreen, toggleMini],
	)

	const handleWindow = useCallback(function (action: WindowAction) {
		electron.send("window", action)
	}, [])

	const search = useSearch(query)

	const [exploreTab, setExploreTab] = useState<ExploreTab>("browse")
	const [exploreFilters, setExploreFilters] = useState<ExploreFilters>({
		mood: null,
		genres: [],
	})

	const openTag = useCallback(
		function (kind: "genre" | "mood", tag: Tag) {
			used("tag")
			setExploreFilters(
				kind === "mood"
					? { mood: tag.id, genres: [] }
					: { mood: null, genres: [tag.id] },
			)
			setExploreTab("browse")
			setIsFullScreen(false)
			open({ view: "explore" })
		},
		[open],
	)

	// Latched rather than tracking the current view: nothing is requested until
	// Explore is opened for the first time, and leaving and coming back does not
	// throw away what was already loaded.
	const [exploreOpened, setExploreOpened] = useState(false)
	useEffect(
		function () {
			if (view === "explore") {
				setExploreOpened(true)
			}
		},
		[view],
	)

	const taxonomy = useTaxonomy(exploreOpened)
	const explore = useExplore(exploreFilters, exploreOpened)
	const { outputs, refresh: refreshOutputs } = useAudioOutputs()

	useAudioOutput(audioEl, preferences.outputDevice)

	// The embedded players are cross-origin, so the renderer cannot route them.
	// The main process can, and is asked to whenever the choice or the show
	// changes. Sending on both is deliberate: a device chosen mid-show has to
	// reach the player that is already running, and a show started later has to
	// pick up the choice already made.
	//
	// The label goes over rather than the id, because device ids are salted per
	// origin: the id held here does not name the same device inside the player's
	// frame, and passing it there rejects with NotFoundError.
	const outputLabel = useMemo(
		function () {
			if (preferences.outputDevice === "") {
				return ""
			}
			return outputs.find((o) => o.id === preferences.outputDevice)?.label ?? null
		},
		[outputs, preferences.outputDevice],
	)

	useEffect(
		function () {
			// null means the device list has not caught up with the saved choice yet.
			// Sending now would route to the default and look like the setting had
			// been ignored, so it waits for the list instead.
			if (!recorded || outputLabel === null) {
				return
			}
			electron.send("frame-output", outputLabel)
		},
		[outputLabel, recorded],
	)

	const forgetOutputDevice = useCallback(
		function () {
			updatePreferences((prefs) => ({ ...prefs, outputDevice: "" }))
		},
		[updatePreferences],
	)
	useReconcileOutput(outputs, preferences.outputDevice, forgetOutputDevice)

	const {
		devices: castDevices,
		discover: discoverCast,
		idle: idleCast,
		rescan: rescanCast,
	} = useCastDevices()
	const castState = useCastState()

	const casting = armed && castState.device !== null

	// While a device is playing, the local element is idle by design, so its
	// status would read "idle" and look broken. The device's own state is the
	// truthful answer to "is this playing", and it maps onto the same vocabulary
	// the status dot and label already speak.
	const displayStatus: PlayerStatus = armed
		? castState.status === "buffering"
			? "connecting"
			: castState.status
		: playback.status

	// Opening the cast menu is the first point at which browsing the network is
	// justified, since that is when someone is actually looking for a device.
	const handleOpenCast = useCallback(
		function () {
			discoverCast()
		},
		[discoverCast],
	)

	const handleStopCast = useCallback(function () {
		setCastTarget(null)
	}, [])

	// The local element is not in the audio path while casting, so its volume is
	// meaningless. Without this the slider moves, the mute button lights up, and
	// the speaker in the other room carries on regardless.
	useEffect(
		function () {
			if (!armed) {
				return
			}
			setCastVolume(muted ? 0 : preferences.volume, muted)
		},
		[armed, muted, preferences.volume],
	)

	const setMixtapeFormat = useCallback(
		function (mixtapeFormat: "mp3" | "aac") {
			updatePreferences((prefs) => ({ ...prefs, mixtapeFormat }))
		},
		[updatePreferences],
	)

	const setLiveDelivery = useCallback(
		function (liveDelivery: "hls" | "direct") {
			updatePreferences((prefs) => ({ ...prefs, liveDelivery }))
		},
		[updatePreferences],
	)

	const setOutputDevice = useCallback(
		function (outputDevice: string) {
			used("output-device")
			updatePreferences((prefs) => ({ ...prefs, outputDevice }))
		},
		[updatePreferences],
	)

	// Probe the direct stream even when playing HLS: the probe decodes MPEG
	// frames, and an .m3u8 is a playlist, so pointing it at the playlist would
	// report nothing. Same audio either way, so the figures still describe what
	// is being heard.
	const probeSrc = useMemo(
		function () {
			if (active?.kind === "channel") {
				return streams[active.id]
			}
			return src
		},
		[active, src],
	)
	const streamInfo = useStreamInfo(probeSrc)
	const outputSampleRate = useOutputSampleRate(preferences.outputDevice)
	// Only a genuine reconnect counts. The first connect is not a recovery.
	const health = useStreamHealth(
		audioEl,
		Boolean(active) && !armed,
		playback.stream === "reconnecting",
	)

	// Whether the show on screen is the one in the player.
	const viewingRecording = sameRecording(show, recorded)
	const viewingPlaying = viewingRecording && playback.recordingWanted

	const toggleShow = useCallback(
		function () {
			if (viewingPlaying) {
				stop()
			} else if (show) {
				playShow(show)
			}
		},
		[show, viewingPlaying, stop, playShow],
	)

	// What to call a recording's state. A recording is not live whatever the
	// player status says, and the bar, the mini player and full screen should all
	// use the same word for it. Undefined means this is not a recording, and the
	// ordinary live vocabulary applies.
	const loadedShow = playback.onRecording ? recorded : null
	const recordingStatus = loadedShow
		? playback.recordingWanted || queue.moving
			? audible
				? "Playing"
				: "Loading"
			: "Paused"
		: undefined

	// Only a recording has a length, so everything else shows no scrub bar.
	const position = loadedShow ? (recording?.position ?? 0) : 0
	const duration = loadedShow ? (recording?.duration ?? 0) : 0

	const now = useMemo(
		() => describe(active, loadedShow, mixtape, live.data),
		[active, live.data, mixtape, loadedShow],
	)

	useMetadata(
		playback.recordingWanted
			? "NTS"
			: channel
				? `NTS ${channel}`
				: active
					? "NTS"
					: null,
		now,
	)

	// Holding a key down repeats it, and that is still one moment.
	const savedAt = useRef(0)
	const saveMoment = useCallback(
		function () {
			if (Date.now() - savedAt.current < 1000) {
				return
			}
			const moment = momentFrom({
				now,
				active,
				recording: loadedShow,
				position,
				live: live.data,
				delivery,
			})
			if (!moment) {
				return
			}
			savedAt.current = Date.now()
			updateLibrary((lib) => ({ ...lib, moments: [moment, ...lib.moments] }))
			electron.send("moment-saved", moment.title)
			used("moment-save")
			notify({ message: "Saved to Moments, in Library" })
		},
		[now, active, loadedShow, position, live.data, delivery, updateLibrary],
	)
	useKeydown("s", saveMoment, [saveMoment])

	// The tray menu, and the shortcut that works from other apps.
	const saveable = active !== null || loadedShow !== null
	const onAir1 = live.data?.channel1?.now.name ?? ""
	const onAir2 = live.data?.channel2?.now.name ?? ""
	useEffect(
		function () {
			const transport: Transport = {
				playing,
				title: now.title,
				channel,
				saveable,
				onAir: [onAir1, onAir2],
			}
			electron.send("transport", transport)
		},
		[playing, now.title, channel, saveable, onAir1, onAir2],
	)
	useEvent(
		"command",
		function (command: Command) {
			if (command === "toggle") {
				toggle()
			} else if (command === "channel-1") {
				play({ kind: "channel", id: 1 })
			} else if (command === "channel-2") {
				play({ kind: "channel", id: 2 })
			} else {
				if (command === "save-moment-key") {
					used("shortcut")
				}
				saveMoment()
			}
		},
		[toggle, play, saveMoment],
	)

	// Held in a ref so a show change does not restart the cast. Re-issuing LOAD
	// is the only way to update what the device displays, and it interrupts the
	// audio, which is a bad trade for a title that is right either way.
	const nowRef = useRef(now)
	nowRef.current = now

	// Hand the device the stream URL and let it fetch the audio itself. That is
	// what makes casting worth having: the stream reaches the speaker untouched
	// and keeps playing whatever this machine does afterwards.
	useEffect(
		function () {
			if (!castTarget || !src) {
				return
			}

			const meta = nowRef.current
			const isHls = src.includes(".m3u8")

			startCast(castTarget, {
				url: src,
				contentType: isHls ? "application/vnd.apple.mpegurl" : "audio/mpeg",
				// NTS delivers HLS as MP3 segments, where a receiver would otherwise
				// assume AAC and refuse them.
				...(isHls ? { hlsSegmentFormat: "mp3" as const } : {}),
				...(isHls ? { fallback: directFallback(src) } : {}),
				title: meta.title,
				subtitle: meta.subtitle,
				image: meta.image,
			}).then(function (result) {
				if (!result.started) {
					// Falling back to local playback beats sitting in silence while
					// every indicator insists a device has it.
					console.warn("could not cast:", result.reason)
					reportProblem("cast", result.reason)
					setCastTarget(null)
				}
			})

			return function () {
				stopCast()
			}
		},
		[castTarget, src],
	)

	const shown = useShown()
	useFollowAlerts(live.data, library.shows, preferences.followAlerts, channel, shown)
	useEvent("play-channel", function (id: 1 | 2) {
		used("follow-alert")
		play({ kind: "channel", id })
	})

	// The channel to come back to, and coming back to it.
	useEffect(
		function () {
			if (channel) {
				updatePreferences((prefs) =>
					prefs.lastChannel === channel ? prefs : { ...prefs, lastChannel: channel },
				)
			}
		},
		[channel, updatePreferences],
	)
	const atOpening = useRef(preferences)
	useEffect(
		function () {
			if (atOpening.current.playOnOpen) {
				play({ kind: "channel", id: atOpening.current.lastChannel })
			}
		},
		[play],
	)

	const [openAtLogin, setOpenAtLogin] = useState({ available: false, on: false })
	const [usageAvailable, setUsageAvailable] = useState(false)
	useEffect(function () {
		electron.invoke("open-at-login").then(
			(x) => x && setOpenAtLogin(x),
			() => {},
		)
		electron.invoke("usage-available").then(
			(x) => setUsageAvailable(x === true),
			() => {},
		)
	}, [])

	const setPreference = useCallback(
		function (change: Partial<Preferences>) {
			updatePreferences((prefs) => ({ ...prefs, ...change }))
		},
		[updatePreferences],
	)

	useSettingsUsage(preferences, openAtLogin, shown)

	// Nothing is counted until this has been put in front of someone.
	const asking = usageAvailable && preferences.usage === "ask"
	useEffect(
		function () {
			if (asking && shown && !preferences.noticeSeen) {
				updatePreferences((prefs) => ({ ...prefs, noticeSeen: true }))
			}
		},
		[asking, shown, preferences.noticeSeen, updatePreferences],
	)

	useViewUsage(
		isShowingHelp ? "help" : mini ? "mini-player" : viewName(page, exploreTab),
		shown,
	)
	useListeningUsage({
		what:
			channel !== null
				? `live-${channel}`
				: active
					? "mixtape"
					: playback.recordingWanted
						? "recording"
						: null,
		status: displayStatus,
		casting,
		offline: isOffline,
		position,
	})

	// Each page starts at the top, and going back returns to where it was left.
	const content = useRef<HTMLElement | null>(null)
	const pageKey = JSON.stringify(page)
	const depth = useRef<Record<string, number>>({})
	useLayoutEffect(
		function () {
			const el = content.current
			if (!el) {
				return
			}
			el.scrollTop = depth.current[pageKey] ?? 0
			const note = () => {
				depth.current[pageKey] = el.scrollTop
			}
			el.addEventListener("scroll", note, { passive: true })
			return () => el.removeEventListener("scroll", note)
		},
		[pageKey],
	)

	const Embed = recorded?.source ? EMBEDS[recorded.source.source] : null

	return (
		<>
			<Splash hide={live.answered || isOffline} />
			{/* Hidden rather than unmounted. The mini player is a different view of
			    the same session, and tearing the shell down would drop the schedule,
			    the search, the scroll position and everything else the moment
			    someone shrank the window. */}
			<div className={classnames(css.shell, { [css.hidden]: mini })}>
				<TitleBar
					onAction={handleMenu}
					onWindow={handleWindow}
					onMini={toggleMini}
					update={update}
					outputs={outputs}
					outputDevice={preferences.outputDevice}
					onOutputDevice={setOutputDevice}
					onRefreshOutputs={refreshOutputs}
					castDevices={castDevices}
					castTarget={castTarget}
					castingNow={casting}
					canCast={src !== null}
					castStatus={castState.status}
					castError={castState.error}
					onOpenCast={handleOpenCast}
					onCloseCast={idleCast}
					onCast={function (device) {
						used("cast")
						setCastTarget(device)
					}}
					onStopCast={handleStopCast}
					onRescanCast={rescanCast}
				/>
				<Nav
					view={view}
					onView={function (next) {
						if (next === "episode") {
							jump({ view: "episode", url: lastEpisode ?? "" })
						} else if (next === "library") {
							jump({ view: "library", tab: libraryTab })
						} else {
							jump({ view: next })
						}
					}}
					hasArchive={lastEpisode !== null}
					onHelp={() => setIsShowingHelp(true)}
				/>
				<main className={css.content} ref={content}>
					<Offline hide={!isOffline} />
					{asking ? (
						<UsageNote
							onAnswer={(yes) =>
								updatePreferences((prefs) => ({
									...prefs,
									noticeSeen: true,
									usage: yes ? "yes" : "no",
								}))
							}
							onExternal={openExternal}
						/>
					) : null}
					{/* An episode and a show have their own. The rest only need one when
					    they were reached from another page, as a clicked tag does. */}
					{pages.previous && view !== "episode" && view !== "show" ? (
						<button type="button" className={css.backLink} onClick={back}>
							← {backLabel(pages.previous)}
						</button>
					) : null}
					{view === "live" ? (
						<>
							<CarryOn onResume={playFrom} />
							<NewEpisodes onOpen={openEpisode} />
							<LiveView
								live={live.data}
								source={active}
								onPlay={play}
								onFromStart={function (url) {
									used("play-from-start")
									void playFrom(url, 0)
								}}
								onStop={stop}
								onOpenNTS={openOnNTS}
								onShow={openShowPage}
								onTag={openTag}
							/>
						</>
					) : null}
					{view === "explore" ? (
						<ExploreView
							taxonomy={taxonomy}
							filters={exploreFilters}
							onFilters={function (filters) {
								used("filter")
								setExploreFilters(filters)
							}}
							state={explore}
							tab={exploreTab}
							onTab={function (tab) {
								if (tab !== "browse") {
									used("collection")
								}
								setExploreTab(tab)
							}}
							onOpen={openEpisode}
						/>
					) : null}
					{view === "mixtapes" ? (
						openMixtape && mix.data.some((m) => m.alias === openMixtape) ? (
							<MixtapeDetail
								mixtape={
									mix.data.find(
										(m) => m.alias === openMixtape,
									) as (typeof mix.data)[0]
								}
								playing={sameSource(active, {
									kind: "mixtape",
									alias: openMixtape,
								})}
								onPlay={() => play({ kind: "mixtape", alias: openMixtape })}
								onStop={stop}
								onBack={() => setOpenMixtape(null)}
							/>
						) : (
							<MixtapesView
								mixtapes={mix.data}
								loading={mix.loading}
								source={active}
								onSelect={setOpenMixtape}
								onPlay={(alias) => play({ kind: "mixtape", alias })}
								onStop={stop}
							/>
						)
					) : null}
					{view === "schedule" ? (
						<ScheduleView live={live.data} onOpen={openEpisode} />
					) : null}
					{view === "settings" ? (
						<SettingsView
							outputs={outputs}
							outputDevice={preferences.outputDevice}
							onOutputDevice={setOutputDevice}
							onRefreshOutputs={refreshOutputs}
							liveDelivery={preferences.liveDelivery}
							onLiveDelivery={setLiveDelivery}
							mixtapeFormat={preferences.mixtapeFormat}
							onMixtapeFormat={setMixtapeFormat}
							update={update}
							onAction={handleMenu}
							onExternal={openExternal}
							preferences={preferences}
							onPreference={setPreference}
							openAtLogin={openAtLogin}
							onOpenAtLogin={function (on) {
								setOpenAtLogin((x) => ({ ...x, on }))
								electron.send("open-at-login", on)
								if (on) {
									used("open-at-login")
								}
							}}
							usageAvailable={usageAvailable}
						/>
					) : null}
					{page.view === "library" ? (
						<LibraryView
							tab={page.tab}
							onTab={function (tab) {
								setLibraryTab(tab)
								jump({ view: "library", tab })
							}}
							onOpen={openEpisode}
							onShow={openShowPage}
							onPlayQueue={function () {
								used("queue-play")
								void queue.playNext()
							}}
							onMoment={function (moment) {
								used("moment-open")
								void playFrom(moment.url, startOf(moment))
							}}
							history={history}
							onClearHistory={function () {
								used("history-clear")
								electron.send("history-clear")
							}}
						/>
					) : null}
					{page.view === "show" ? (
						<ShowPageView
							key={page.alias}
							alias={page.alias}
							backLabel={backLabel(pages.previous)}
							onBack={back}
							onOpen={openEpisode}
							onExternal={openExternal}
						/>
					) : null}
					{view === "search" ? (
						<SearchView
							query={query}
							onQuery={setQuery}
							state={search}
							order={sortOrder}
							onOrder={setSortOrder}
							onOpen={openEpisode}
						/>
					) : null}
					{page.view === "episode" ? (
						<ArchiveView
							key={page.url}
							show={show}
							failed={failed}
							onRetry={() => openEpisode(page.url)}
							backLabel={backLabel(pages.previous)}
							onBack={back}
							playing={viewingPlaying}
							starting={viewingPlaying && !audible}
							position={viewingRecording ? (recording?.position ?? 0) : 0}
							duration={viewingRecording ? (recording?.duration ?? 0) : 0}
							onSeek={seek}
							onToggle={toggleShow}
							place={show && !viewingRecording ? placeIn(library, show.url) : 0}
							onStartOver={() => show && playShow(show, 0)}
							onOriginal={openExternal}
							onOpen={openEpisode}
							onShow={openShowPage}
							onTag={openTag}
						/>
					) : null}
				</main>
				<NowPlayingBar
					now={now}
					probe={streamInfo.probe}
					status={displayStatus}
					playing={playing}
					position={position}
					duration={duration}
					onSeek={seek}
					onOpenPlaying={
						loadedShow
							? () => open({ view: "episode", url: showURL(loadedShow.url) })
							: undefined
					}
					statusLabel={recordingStatus}
					paused={loadedShow !== null && !playing}
					volume={preferences.volume}
					muted={muted}
					source={active}
					onChannel={toggleChannel}
					health={health}
					onToggle={toggle}
					onVolume={(v) => {
						setMuted(false)
						setVolume(v)
					}}
					onMute={toggleMute}
					sleep={sleep}
					onExpand={openFullScreen}
					onMoment={saveable ? saveMoment : null}
					keepGoing={
						loadedShow
							? {
									on: preferences.keepGoing,
									toggle: () => setPreference({ keepGoing: !preferences.keepGoing }),
								}
							: null
					}
					onNext={
						library.queue.length > 0
							? function () {
									used("queue-play")
									void queue.playNext()
								}
							: null
					}
				/>
			</div>

			{isFullScreen ? (
				<FullScreen
					now={now}
					statusLabel={recordingStatus}
					position={position}
					duration={duration}
					onSeek={seek}
					probe={streamInfo.probe}
					probeLoading={streamInfo.loading}
					health={health}
					detailed={detailedStream}
					onDetailed={setDetailedStream}
					sleep={sleep}
					outputSampleRate={outputSampleRate}
					casting={armed}
					archive={playback.recordingWanted ? recorded : null}
					onOpenUrl={openExternal}
					status={displayStatus}
					playing={playing}
					volume={muted ? 0 : preferences.volume}
					onToggle={toggle}
					onVolume={(v) => {
						setMuted(false)
						setVolume(v)
					}}
					onShowPage={function (alias) {
						setIsFullScreen(false)
						openShowPage(alias)
					}}
					onTag={openTag}
					onClose={() => setIsFullScreen(false)}
				/>
			) : null}

			{mini ? (
				<MiniPlayer
					now={now}
					source={active}
					statusLabel={recordingStatus}
					position={position}
					duration={duration}
					status={displayStatus}
					playing={playing}
					onToggle={toggle}
					onExpand={toggleMini}
					onClose={() => handleWindow("close")}
				/>
			) : null}

			<Player
				src={armed ? null : src}
				playing={Boolean(active) && !armed}
				onPlay={() => {}}
				onStop={() => {}}
				onStatus={playback.onStream}
				onElement={setAudioEl}
				volume={muted ? 0 : preferences.volume * fade}
			/>

			{recording && Embed ? (
				<Embed
					key={`${recording.show.source?.url}_${recording.run}`}
					show={recording.show}
					playing={playback.recordingWanted}
					onPlay={playback.onPlay}
					onStop={playback.onPause}
					onEnd={endRecording}
					onLoad={playback.onLength}
					onProgress={playback.onProgress}
					seek={recording.seek}
					volume={muted ? 0 : preferences.volume * fade}
				/>
			) : null}

			<Help hide={!isShowingHelp} onHide={() => setIsShowingHelp(false)} />
		</>
	)
}

/** A page by the name it is counted under. See docs/usage-data.md. */
function viewName(page: Page, tab: ExploreTab): string {
	switch (page.view) {
		case "live":
			return "home"
		case "library":
			return page.tab
		case "explore":
			return tab === "browse" ? "explore" : "collections"
		default:
			return page.view
	}
}

function clamp(min: number, max: number, number: number): number {
	return Math.min(max, Math.max(min, number))
}
