import { useEffect, useRef } from "react"

import type { ShowInfo } from "~/app/show"
import { rememberPlace } from "~/lib/library"
import { fromShow } from "./episodes"
import { useLibrary } from "./library"
import type { Recording } from "./playback"

// Often enough that a crash costs seconds, seldom enough not to be writing to
// disk all evening.
const EVERY = 15

/** Keeps hold of how far into each recording someone got. */
export function useRememberPlace(recording: Recording | null): void {
	const { updateLibrary } = useLibrary()
	const show = recording?.show ?? null
	const audible = recording?.audible ?? false
	const position = recording?.position ?? 0
	const duration = recording?.duration ?? 0

	const at = useRef({ position, duration })
	const saved = useRef({ url: "", position: 0 })

	const save = useRef((_show: ShowInfo) => {})
	save.current = function (which: ShowInfo) {
		const { position, duration } = at.current
		saved.current = { url: which.url, position }
		if (duration > 0) {
			updateLibrary((lib) => rememberPlace(lib, fromShow(which), position, duration))
		}
	}

	// Pausing, switching and finishing all end up here. It has to come before the
	// effect that moves `at` on, so that it still sees the show being left.
	useEffect(
		function () {
			if (!audible || !show) {
				return
			}
			return () => save.current(show)
		},
		[audible, show],
	)

	useEffect(
		function () {
			at.current = { position, duration }
			if (!audible || !show || duration <= 0) {
				return
			}
			const last = saved.current
			if (last.url !== show.url || Math.abs(position - last.position) >= EVERY) {
				save.current(show)
			}
		},
		[audible, show, position, duration],
	)
}
