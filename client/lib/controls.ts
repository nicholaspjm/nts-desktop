import { useEffect, useRef, useState } from "react"

import type { UpdateState } from "~/app/updates"
import { electron } from "../electron"
import { used } from "./usage"
import { useEvent } from "./use-event"

type Transport = {
	position: number
	duration: number
	seek: (to: number) => void
}

type KeyDetails = { seekTime?: number; seekOffset?: number }

const SKIP = 30

const PLAYERS = ["https://w.soundcloud.com", "https://player-widget.mixcloud.com"]

const SEEKING = [
	"nexttrack",
	"previoustrack",
	"seekforward",
	"seekbackward",
	"seekto",
] as const

/** Registers for these keys, and gives back the way to let go of them. */
function register(
	actions: readonly MediaSessionAction[],
	act: (action: string, details: KeyDetails) => void,
) {
	const set = (action: MediaSessionAction, fn: MediaSessionActionHandler | null) => {
		try {
			navigator.mediaSession?.setActionHandler(action, fn)
		} catch {
			// Older runtimes reject unknown actions; nothing to do about it.
		}
	}
	for (const action of actions) {
		set(action, (details) => act(action, details))
	}
	return function () {
		for (const action of actions) {
			set(action, null)
		}
	}
}

/**
 * Hardware media keys.
 *
 * The keyboard's play/pause key, and the button on a pair of headphones, reach
 * the page through the media session rather than as ordinary key events, so
 * they do nothing at all unless handlers are registered. For an app meant to
 * play in the background while you do something else, that matters.
 *
 * Next and previous move thirty seconds within a recording. Live radio has
 * nowhere to skip to, so there they are left unregistered and the system shows
 * them as unavailable.
 */
export function useMediaKeys(
	playing: boolean,
	onPlay: () => void,
	onStop: () => void,
	transport: Transport | null,
) {
	const latest = useRef({ playing, onPlay, onStop, transport })
	latest.current = { playing, onPlay, onStop, transport }

	const act = useRef(function (action: string, details: KeyDetails) {
		const { playing, onPlay, onStop, transport } = latest.current
		used("media-key")

		if (action === "play") {
			if (!playing) {
				onPlay()
			}
			return
		}
		if (action === "pause" || action === "stop") {
			onStop()
			return
		}
		if (!transport || transport.duration <= 0) {
			return
		}
		const to = (position: number) =>
			transport.seek(Math.round(Math.min(transport.duration, Math.max(0, position))))
		const step = details.seekOffset ?? SKIP
		if (action === "nexttrack" || action === "seekforward") {
			to(transport.position + step)
		} else if (action === "previoustrack" || action === "seekbackward") {
			to(transport.position - step)
		} else if (action === "seekto" && details.seekTime !== undefined) {
			to(details.seekTime)
		}
	})

	useEffect(() => register(["play", "pause", "stop"], act.current), [])

	const seekable = transport !== null && transport.duration > 0
	useEffect(
		function () {
			if (seekable) {
				return register(SEEKING, act.current)
			}
		},
		[seekable],
	)

	// While a recording plays, the system gives the keys to the embedded player,
	// which passes them on. See app/frame-audio.ts.
	useEffect(function () {
		function receive(evt: MessageEvent) {
			if (PLAYERS.includes(evt.origin) && evt.data?.nts === "media-key") {
				act.current(evt.data.action, evt.data)
			}
		}
		window.addEventListener("message", receive)
		return () => window.removeEventListener("message", receive)
	}, [])

	useEffect(
		function () {
			if (!("mediaSession" in navigator)) {
				return
			}
			// Keeps the OS transport showing the right state.
			navigator.mediaSession.playbackState = playing ? "playing" : "paused"
		},
		[playing],
	)
}

export type SleepTimer = {
	// Seconds left, or null when no timer is set.
	remaining: number | null
	set: (minutes: number) => void
	cancel: () => void
}

const FADE_SECONDS = 20

/**
 * Stops playback after a chosen interval, fading over the last stretch rather
 * than cutting, which is unpleasant if you are still awake to hear it.
 *
 * The fade is applied as a multiplier so the stored volume is never touched:
 * cancelling mid-fade returns to exactly the level that was set.
 */
export function useSleepTimer(
	playing: boolean,
	onStop: () => void,
	onFade: (multiplier: number) => void,
): SleepTimer {
	const [endsAt, setEndsAt] = useState<number | null>(null)
	const [remaining, setRemaining] = useState<number | null>(null)

	const stop = useRef(onStop)
	const fade = useRef(onFade)
	stop.current = onStop
	fade.current = onFade

	useEffect(
		function () {
			if (endsAt === null) {
				setRemaining(null)
				fade.current(1)
				return
			}

			const tick = setInterval(function () {
				const left = Math.max(0, Math.round((endsAt - Date.now()) / 1000))
				setRemaining(left)

				if (left <= 0) {
					setEndsAt(null)
					fade.current(1)
					stop.current()
					return
				}

				fade.current(left < FADE_SECONDS ? left / FADE_SECONDS : 1)
			}, 500)

			return function () {
				clearInterval(tick)
			}
		},
		[endsAt],
	)

	// A timer with nothing playing is just a pending surprise.
	useEffect(
		function () {
			if (!playing && endsAt !== null) {
				setEndsAt(null)
			}
		},
		[playing, endsAt],
	)

	return {
		remaining,
		set: (minutes: number) => setEndsAt(Date.now() + minutes * 60_000),
		cancel: () => setEndsAt(null),
	}
}

export type HistoryEntry = {
	name: string
	kind: "channel" | "mixtape" | "archive"
	url?: string
	detail?: string
	at: string
}

export function useHistory(refreshKey: number): HistoryEntry[] {
	const [entries, setEntries] = useState<HistoryEntry[]>([])

	// refreshKey is a prop, not an outer-scope value: it changes on every render
	// that should re-read the list, so the dependency is real.
	// biome-ignore lint/correctness/useExhaustiveDependencies: prop, not outer scope
	useEffect(
		function () {
			let cancelled = false
			electron
				.invoke("history")
				.then(function (list: HistoryEntry[] | null) {
					if (!cancelled) {
						setEntries(Array.isArray(list) ? list : [])
					}
				})
				.catch(() => {})
			return function () {
				cancelled = true
			}
		},
		[refreshKey],
	)

	return entries
}

export type { UpdateState }

/**
 * What the main process is doing about a new version.
 *
 * It downloads and installs them by itself. This only says how that is going.
 */
export function useUpdate(): UpdateState | null {
	const [state, setState] = useState<UpdateState | null>(null)

	useEvent("update", setState)
	useEffect(function () {
		let cancelled = false
		electron
			.invoke("update")
			.then(function (result: UpdateState | null) {
				if (!cancelled && result) {
					setState(result)
				}
			})
			.catch(() => {})
		return function () {
			cancelled = true
		}
	}, [])

	return state
}
