import { useEffect, useRef } from "react"

import type { Recording } from "./playback"
import { reportProblem, track } from "./usage"

// Mixcloud has been seen to take fifteen seconds and then play perfectly well.
const PATIENCE = 30_000

/**
 * Notices a recording that is never going to play.
 *
 * A deleted recording, or a player that cannot load, says nothing at all: it
 * would go on saying "Loading" until someone pressed Stop.
 */
export function useGiveUp(
	recording: Recording | null,
	wanted: boolean,
	offline: boolean,
	onGiveUp: () => void,
): void {
	const audible = recording?.audible ?? false
	const show = recording?.show
	const run = recording?.run

	const latest = useRef(onGiveUp)
	latest.current = onGiveUp

	const heard = useRef(false)
	// biome-ignore lint/correctness/useExhaustiveDependencies: a new show or a new run has not been heard yet
	useEffect(
		function () {
			heard.current = false
		},
		[show, run],
	)
	useEffect(
		function () {
			heard.current ||= audible
		},
		[audible],
	)

	const stuck = wanted && !audible && !offline
	// biome-ignore lint/correctness/useExhaustiveDependencies: each show, and each run of it, gets its own time
	useEffect(
		function () {
			if (!stuck) {
				return
			}
			const timer = setTimeout(function () {
				if (!heard.current) {
					track({
						kind: "start",
						name: "recording",
						seconds: PATIENCE / 1000,
						value: "failed",
					})
				}
				reportProblem("recording", "recording did not play")
				latest.current()
			}, PATIENCE)
			return () => clearTimeout(timer)
		},
		[stuck, show, run],
	)
}
