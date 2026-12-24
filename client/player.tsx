import Hls from "hls.js"
import { useCallback, useEffect, useRef, useState } from "react"

export type PlayerStatus =
	| "idle"
	| "connecting"
	| "playing"
	| "reconnecting"
	| "failed"

type Props = {
	src: string | null
	playing: boolean
	onPlay: () => void
	onStop: () => void
	onStatus?: (status: PlayerStatus) => void
	onElement?: (element: HTMLAudioElement | null) => void
	volume?: number
}

// The NTS live streams are continuous Icecast-style connections with no
// manifest. When a CDN edge drops us, or the machine sleeps, or the network
// blips, the audio element just goes quiet: it does not retry on its own, and
// often does not even fire an `error`. These drive a watchdog that notices and
// reconnects.
const STALL_TIMEOUT = 10_000
const STALL_POLL = 2_000
// The clock ticks several times a second, so this recent means still audible.
const ADVANCING = 3_000
// Pause before asking a failing server again, so a dead one is not hammered.
const LOAD_RETRY = 2_000
const BACKOFF_MIN = 1_000
const BACKOFF_MAX = 30_000

// MEDIA_ERR_SRC_NOT_SUPPORTED. A transient CDN hiccup can surface this way, so
// don't call it broken on the first one. After this many in a row the app says
// the stream is unavailable and only checks back now and then.
const ERR_SRC_NOT_SUPPORTED = 4
const MAX_FORMAT_FAILURES = 5

function isHls(src: string): boolean {
	return src.includes(".m3u8")
}

function reconnectURL(src: string, attempt: number): string {
	// Vary the URL so we open a genuinely new connection rather than having a
	// dead one served back to us.
	const separator = src.includes("?") ? "&" : "?"
	return `${src}${separator}_reconnect=${attempt}`
}

export function Player(props: Props) {
	const { src, playing, onStop, onPlay, onStatus, onElement, volume = 1 } = props

	const ref = useRef<HTMLAudioElement | null>(null)

	// Hand the element up so it can be metered. Web Audio needs the element
	// itself, and createMediaElementSource may only ever be called once on it.
	const elementHandler = useRef(onElement)
	elementHandler.current = onElement
	const attach = useCallback(function (element: HTMLAudioElement | null) {
		ref.current = element
		elementHandler.current?.(element)
	}, [])

	// Held in a ref so changing the callback doesn't tear down the watchdog.
	const statusHandler = useRef(onStatus)
	statusHandler.current = onStatus
	const status = useRef<PlayerStatus>("idle")

	const report = useCallback(function (next: PlayerStatus) {
		if (status.current === next) {
			return
		}
		status.current = next
		statusHandler.current?.(next)
	}, [])

	// Whether the user wants audio, as opposed to whether the element happens to
	// be playing right now. The watchdog must only act when these disagree.
	const wanted = useRef(playing)
	wanted.current = playing

	// Set while we tear a connection down and open a new one, so the resulting
	// `pause` event isn't reported to the parent as the user stopping playback.
	const reconnecting = useRef(false)

	const attempts = useRef(0)
	const formatFailures = useRef(0)
	const retry = useRef<ReturnType<typeof setTimeout> | null>(null)
	const progressedAt = useRef(0)
	const position = useRef(0)

	const hls = useRef<Hls | null>(null)
	// Bumped to throw the HLS connection away and build another.
	const [generation, setGeneration] = useState(0)

	const clearRetry = useCallback(function () {
		if (retry.current !== null) {
			clearTimeout(retry.current)
			retry.current = null
		}
	}, [])

	const reconnect = useCallback(
		function () {
			// Never stack attempts: one in flight at a time.
			if (!wanted.current || !src || retry.current !== null) {
				return
			}

			// A server that is down looks exactly like a source that cannot be
			// decoded, so this says so but goes on asking, slowly. Giving up meant a
			// long outage needed someone to come and press play.
			const failing = formatFailures.current >= MAX_FORMAT_FAILURES
			report(failing ? "failed" : "reconnecting")

			const wait = failing
				? BACKOFF_MAX
				: Math.min(BACKOFF_MIN * 2 ** attempts.current, BACKOFF_MAX)
			attempts.current += 1

			retry.current = setTimeout(function () {
				retry.current = null

				const audio = ref.current
				if (!audio || !wanted.current) {
					return
				}

				reconnecting.current = true
				progressedAt.current = Date.now()
				position.current = 0

				// Playing the element again does nothing for HLS: once hls.js has given
				// up on the playlist there is nothing behind it. It has to be rebuilt.
				if (isHls(src)) {
					reconnecting.current = false
					setGeneration((n) => n + 1)
					return
				}

				audio.src = reconnectURL(src, attempts.current)
				audio.load()
				audio.play().then(
					function () {
						reconnecting.current = false
					},
					function () {
						reconnecting.current = false
						// Still down. Back off and try again.
						reconnect()
					},
				)
			}, wait)
		},
		[src, report],
	)

	useEffect(
		function () {
			const audio = ref.current
			if (!audio) {
				return
			}

			function handlePlay() {
				onPlay()
			}

			function handlePause() {
				// Swapping connections pauses the element. That isn't the user
				// stopping, and reporting it as such would cancel the reconnect.
				if (reconnecting.current) {
					return
				}
				onStop()
			}

			audio.addEventListener("play", handlePlay)
			audio.addEventListener("pause", handlePause)

			return function () {
				audio.removeEventListener("play", handlePlay)
				audio.removeEventListener("pause", handlePause)
			}
		},
		[onPlay, onStop],
	)

	// hls.js only for playlist sources. Chromium cannot play HLS natively, and
	// the direct MP3 path must stay exactly as it was, so this attaches nothing
	// at all unless the source is a playlist.
	// biome-ignore lint/correctness/useExhaustiveDependencies: generation is what asks for a rebuild
	useEffect(
		function () {
			const audio = ref.current
			if (!audio || !src || !playing || !isHls(src)) {
				return
			}

			if (!Hls.isSupported()) {
				console.warn("HLS source selected but hls.js is unsupported here")
				return
			}

			// These are audio-only streams. Left on, hls.js creates an empty
			// `data:,WEBVTT` caption track that the media CSP then blocks, which is
			// harmless but fills the log with violations for no benefit.
			//
			// The buffer settings are deliberately generous. This app exists to play
			// radio without gaps, and being a minute behind the live edge costs
			// nothing, whereas running two seconds ahead of trouble costs the
			// listener every time the network stutters.
			let retryLoad: ReturnType<typeof setTimeout> | null = null
			const instance = new Hls({
				enableWorker: true,
				enableWebVTT: false,
				enableIMSC1: false,
				enableCEA708Captions: false,

				// Hold a deep forward buffer so a stalled or slow segment is absorbed.
				maxBufferLength: 60,
				maxMaxBufferLength: 180,
				backBufferLength: 30,

				// Sit several segments behind the live edge. Segments are ~12s, so
				// this keeps roughly a minute of cushion, and allows drifting further
				// back rather than skipping when the connection is struggling.
				liveSyncDurationCount: 5,
				liveMaxLatencyDurationCount: 15,

				// Try considerably harder before surfacing a fatal error, since the
				// watchdog's answer is a full reconnect and that is always audible.
				manifestLoadingMaxRetry: 6,
				levelLoadingMaxRetry: 6,
				fragLoadingMaxRetry: 8,
				fragLoadingRetryDelay: 500,
			})
			hls.current = instance
			instance.loadSource(src)
			instance.attachMedia(audio)
			instance.on(Hls.Events.MANIFEST_PARSED, function () {
				audio.play().catch(() => {})
			})
			instance.on(Hls.Events.ERROR, function (_evt, data) {
				if (!data.fatal) {
					return
				}
				// Keep asking while the buffer plays out: there is up to a minute of
				// audio in hand and most drops are over well before it is gone. If the
				// clock does stop, the watchdog rebuilds the connection.
				if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
					if (retryLoad === null) {
						retryLoad = setTimeout(function () {
							retryLoad = null
							instance.startLoad()
						}, LOAD_RETRY)
					}
				} else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
					instance.recoverMediaError()
				}
			})

			return function () {
				if (retryLoad !== null) {
					clearTimeout(retryLoad)
				}
				hls.current = null
				instance.destroy()
			}
		},
		[src, playing, generation],
	)

	useEffect(
		function () {
			const audio = ref.current
			if (!audio) {
				return
			}

			if (!playing || !src) {
				clearRetry()
				attempts.current = 0
				formatFailures.current = 0
				reconnecting.current = false
				audio.pause()
				report("idle")
				return
			}

			progressedAt.current = Date.now()
			position.current = audio.currentTime
			report("connecting")

			// hls.js owns the element for playlist sources: calling load() here
			// would tear its attachment down.
			if (!isHls(src)) {
				audio.load()
				audio.play().catch(function () {
					reconnect()
				})
			}

			function noteProgress() {
				// Read fresh: the poll below can outlive the element.
				const current = ref.current
				if (!current || current.currentTime === position.current) {
					return
				}
				// The clock is advancing, so the stream is healthy: clear the backoff
				// so the next unrelated drop recovers immediately.
				position.current = current.currentTime
				progressedAt.current = Date.now()
				attempts.current = 0
				formatFailures.current = 0
				report("playing")
			}

			function handleFailure() {
				const code = ref.current?.error?.code
				if (code === ERR_SRC_NOT_SUPPORTED) {
					formatFailures.current += 1
				} else {
					formatFailures.current = 0
				}
				reconnect()
			}

			function handleOnline() {
				// The network just came back, so don't sit through the backoff, and
				// give a source that previously failed to decode another chance.
				attempts.current = 0
				formatFailures.current = 0
				clearRetry()
				// Still playing from the buffer. Reconnecting would cut off audio that
				// was never interrupted, so only the loading is resumed.
				if (Date.now() - progressedAt.current < ADVANCING) {
					hls.current?.startLoad()
					return
				}
				reconnect()
			}

			// A live stream should never end. If it does, the connection dropped.
			audio.addEventListener("error", handleFailure)
			audio.addEventListener("ended", handleFailure)
			audio.addEventListener("timeupdate", noteProgress)
			window.addEventListener("online", handleOnline)

			// The failure the events miss: still nominally playing, but the clock
			// stopped advancing and nothing was raised.
			const poll = setInterval(function () {
				noteProgress()
				if (Date.now() - progressedAt.current > STALL_TIMEOUT) {
					reconnect()
				}
			}, STALL_POLL)

			return function () {
				clearInterval(poll)
				audio.removeEventListener("error", handleFailure)
				audio.removeEventListener("ended", handleFailure)
				audio.removeEventListener("timeupdate", noteProgress)
				window.removeEventListener("online", handleOnline)
			}
		},
		[playing, src, reconnect, clearRetry, report],
	)

	useEffect(
		function () {
			if (!ref.current) {
				return
			}
			ref.current.volume = volume
		},
		[volume],
	)

	useEffect(
		function () {
			return function () {
				clearRetry()
			}
		},
		[clearRetry],
	)

	// Deliberately no crossOrigin: setting it makes the request CORS-mode, and
	// the relay's 302 carries no Access-Control-Allow-Origin, so the load fails
	// outright. That also rules out Web Audio metering of these streams, since
	// analysing cross-origin media requires exactly that attribute.
	return <audio src={src ?? undefined} ref={attach} />
}
