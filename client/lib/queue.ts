import { useCallback, useEffect, useRef, useState } from "react"

import type { ShowInfo } from "~/app/show"
import { similarTo } from "./episodes"
import { useLibrary } from "./library"
import type { StreamSource } from "./playback"
import { showURL } from "./shows"
import { used } from "./usage"

type Playing = {
	active: StreamSource | null
	recorded: ShowInfo | null
	// How many times the recording in hand has reached its end.
	run: number
	playing: boolean
	audible: boolean
}

// One recording that will not play is that recording. Two in a row is the host,
// and going on would only empty the queue.
const FAILURES = 2
// How many similar shows to ask about before deciding there are none to play.
const SUGGESTIONS = 5

/**
 * Plays what is lined up, one after another, and then something similar if the
 * listener has asked for that.
 *
 * Finding the next episode takes a moment, and the listener may do something
 * else in the meantime. Whatever they did wins: any change to what is playing
 * calls the search off.
 */
export function useQueue(
	now: Playing,
	lookUp: (url: string) => Promise<ShowInfo | null>,
	play: (show: ShowInfo) => void,
	keepGoing: boolean,
) {
	const { active, recorded, run, playing, audible } = now
	const { library, updateLibrary } = useLibrary()
	const queue = useRef(library.queue)
	queue.current = library.queue
	const going = useRef(keepGoing)
	going.current = keepGoing

	const attempt = useRef(0)
	const [moving, setMoving] = useState(false)

	const cancel = useCallback(function () {
		attempt.current += 1
		setMoving(false)
	}, [])

	const playNext = useCallback(
		async function () {
			attempt.current += 1
			const mine = attempt.current
			setMoving(true)

			for (const episode of [...queue.current]) {
				const show = await lookUp(episode.url).catch(() => null)
				if (attempt.current !== mine) {
					return
				}
				// Not reachable just now, so it stays where it is.
				if (!show) {
					break
				}
				updateLibrary((lib) => ({
					...lib,
					queue: lib.queue.filter((e) => e.url !== episode.url),
				}))
				// Nothing to play for this one, so on to the one after.
				if (show.source) {
					play(show)
					break
				}
			}
			setMoving(false)
		},
		[lookUp, play, updateLibrary],
	)

	// So that two shows alike do not take turns all night.
	const played = useRef(new Set<string>())
	useEffect(
		function () {
			if (recorded) {
				played.current.add(showURL(recorded.url))
			}
		},
		[recorded],
	)

	const playSimilar = useCallback(
		async function (to: ShowInfo) {
			attempt.current += 1
			const mine = attempt.current
			setMoving(true)

			const found = await similarTo(showURL(to.url)).catch(() => [])
			const fresh = found.filter((t) => !played.current.has(showURL(t.url)))
			for (const tile of fresh.slice(0, SUGGESTIONS)) {
				if (attempt.current !== mine) {
					return
				}
				const show = await lookUp(tile.url).catch(() => null)
				if (attempt.current !== mine || !going.current) {
					break
				}
				if (show?.source) {
					used("keep-going")
					play(show)
					break
				}
			}
			if (attempt.current === mine) {
				setMoving(false)
			}
		},
		[lookUp, play],
	)

	/** Called as a recording ends. Marks the gap, so a sleep timer survives it. */
	const ending = useCallback(function () {
		if (queue.current.length > 0 || going.current) {
			setMoving(true)
		}
	}, [])

	const failures = useRef(0)
	useEffect(
		function () {
			if (audible) {
				failures.current = 0
			}
		},
		[audible],
	)
	/** Called as a recording is given up on. */
	const failed = useCallback(
		function () {
			failures.current += 1
			if (failures.current < FAILURES) {
				ending()
			}
		},
		[ending],
	)

	const finished = useRef({ recorded, run })
	// biome-ignore lint/correctness/useExhaustiveDependencies: any of these changing is the listener doing something
	useEffect(
		function () {
			const before = finished.current
			finished.current = { recorded, run }
			cancel()
			const ended = before.recorded === recorded && run > before.run
			if (!ended || playing || failures.current >= FAILURES) {
				return
			}
			if (queue.current.length > 0) {
				void playNext()
			} else if (going.current && recorded) {
				void playSimilar(recorded)
			}
		},
		[active, recorded, run, playing],
	)

	return { moving, playNext, ending, failed, cancel }
}
