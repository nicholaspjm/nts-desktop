import { useEffect, useRef } from "react"

import type { Preferences } from "~/lib/preferences"
import { type ProblemArea, type UsageEvent, settingsOf } from "~/lib/usage"
import { electron } from "../electron"
import type { PlayerStatus } from "./playback"

/**
 * Notes that something was used.
 *
 * Goes nowhere unless the listener has said yes: the main process holds that
 * choice and drops everything until then. Names only ever come from the lists in
 * docs/usage-data.md, never from a show, a search or anything typed.
 */
export function track(event: UsageEvent): void {
	electron.send("usage", event)
}

const lately = new Map<string, number>()

/** Notes one use of a feature. A drag along a slider is one, however many steps. */
export function used(name: string): void {
	const now = Date.now()
	const last = lately.get(name) ?? 0
	lately.set(name, now)
	if (Math.abs(now - last) > 1000) {
		track({ kind: "use", name })
	}
}

export function reportProblem(area: ProblemArea, error: unknown): void {
	electron.send("usage-problem", {
		area,
		message: String(error),
		stack: error instanceof Error ? error.stack : undefined,
	})
}

/** Faults nothing else caught. */
export function watchForProblems(): void {
	window.addEventListener("error", (evt) => {
		reportProblem("renderer", evt.error ?? evt.message)
	})
	window.addEventListener("unhandledrejection", (evt) => {
		// A request given up on because the page moved on is not a fault, and
		// neither is having no internet.
		const name = evt.reason?.name
		if (name === "AbortError" || /Failed to fetch/.test(String(evt.reason))) {
			return
		}
		reportProblem("renderer", evt.reason)
	})
}

const since = (at: number) => Math.round((Date.now() - at) / 1000)

/**
 * What the settings are set to. Sent whenever the window opens or one changes;
 * the main process keeps it to once a day for each.
 */
export function useSettingsUsage(
	preferences: Preferences,
	openAtLogin: { available: boolean; on: boolean },
	shown: boolean,
): void {
	useEffect(
		function () {
			if (!shown || preferences.usage !== "yes") {
				return
			}
			const settings = settingsOf(preferences)
			if (openAtLogin.available) {
				settings["open-at-login"] = openAtLogin.on ? "on" : "off"
			}
			for (const [name, value] of Object.entries(settings)) {
				track({ kind: "setting", name, value })
			}
		},
		[preferences, openAtLogin, shown],
	)
}

const TICK = 60_000

/**
 * Times something for as long as it goes on, leaving out time asleep.
 *
 * With `every`, long stretches are reported in pieces, so a crash loses only the
 * last one. Quitting reports what there is.
 */
function useStretch(
	what: string | null,
	report: (what: string, seconds: number) => void,
	every = Number.POSITIVE_INFINITY,
): void {
	const latest = useRef(report)
	latest.current = report

	useEffect(
		function () {
			if (what === null) {
				return
			}
			let total = 0
			let at = Date.now()
			function count() {
				// A timer that comes back late was held up by the computer sleeping.
				total += Math.min(Date.now() - at, TICK * 1.5)
				at = Date.now()
			}
			function finish() {
				count()
				if (total >= 500) {
					latest.current(what as string, Math.round(total / 1000))
				}
				total = 0
			}
			const timer = setInterval(function () {
				count()
				if (total >= every) {
					finish()
				}
			}, TICK)
			window.addEventListener("pagehide", finish)
			return function () {
				clearInterval(timer)
				window.removeEventListener("pagehide", finish)
				finish()
			}
		},
		[what, every],
	)
}

/** How long each page was looked at. Not while the window is hidden. */
export function useViewUsage(view: string, shown: boolean): void {
	useStretch(shown ? view : null, (name, seconds) =>
		track({ kind: "view", name, seconds }),
	)
}

type Listening = {
	// "live-1", "live-2", "mixtape" or "recording". Null when nothing is on.
	what: string | null
	status: PlayerStatus
	casting: boolean
	offline: boolean
	position: number
}

const PLAYED: Record<string, string> = {
	live: "play-live",
	mixtape: "play-mixtape",
	recording: "play-recording",
}

const STALLED_AFTER = 10_000

/** What was heard, how quickly it started, and what interrupted it. */
export function useListeningUsage(now: Listening): void {
	const { what, status, casting, offline, position } = now
	const kind = what?.startsWith("live") ? "live" : what
	const value = casting ? "cast" : "local"
	const heard = what !== null && status === "playing"

	useStretch(
		heard ? `${what} ${value}` : null,
		function (stretch, seconds) {
			const [name, value] = stretch.split(" ")
			track({ kind: "listen", name, seconds, value })
		},
		10 * TICK,
	)

	// From being asked for to being heard. Only the first time for each thing, so
	// recovering from a drop is not counted as a slow start.
	const waiting = useRef<{ what: string; at: number } | null>(null)
	useEffect(
		function () {
			if (!what || !kind) {
				waiting.current = null
				return
			}
			waiting.current = { what, at: Date.now() }
			used(PLAYED[kind] ?? kind)
		},
		[what, kind],
	)
	useEffect(
		function () {
			const start = waiting.current
			if (!start || !kind || (status !== "playing" && status !== "failed")) {
				return
			}
			waiting.current = null
			track({
				kind: "start",
				name: kind,
				seconds: Math.round((Date.now() - start.at) / 100) / 10,
				value: status === "playing" ? "ok" : "failed",
			})
			if (status === "playing") {
				track({ kind: "milestone", name: "first-play" })
				if (kind === "recording") {
					track({ kind: "milestone", name: "first-recording" })
				}
			}
		},
		[status, kind],
	)

	// Only a fault if everything else on the internet is reachable.
	const broken = status === "failed" && !offline && kind !== null
	useEffect(
		function () {
			if (broken) {
				reportProblem("live", `${kind} stream unavailable`)
			}
		},
		[broken, kind],
	)

	const dropped = status === "reconnecting"
	useEffect(
		function () {
			if (!dropped || !kind) {
				return
			}
			const at = Date.now()
			return () =>
				track({ kind: "trouble", name: "dropout", seconds: since(at), value: kind })
		},
		[dropped, kind],
	)

	useEffect(
		function () {
			if (!offline || !kind) {
				return
			}
			const at = Date.now()
			return () =>
				track({ kind: "trouble", name: "offline", seconds: since(at), value: kind })
		},
		[offline, kind],
	)

	// A recording that says it is playing while the clock stands still. The timer
	// starts again every time the position moves, so it only fires if it stops.
	// biome-ignore lint/correctness/useExhaustiveDependencies: position is what restarts it
	useEffect(
		function () {
			if (kind !== "recording" || status !== "playing") {
				return
			}
			const timer = setTimeout(function () {
				track({
					kind: "trouble",
					name: "stalled",
					seconds: STALLED_AFTER / 1000,
					value: "recording",
				})
			}, STALLED_AFTER)
			return () => clearTimeout(timer)
		},
		[kind, status, position],
	)
}
