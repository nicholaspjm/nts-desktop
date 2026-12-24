import { useCallback, useEffect, useRef, useState } from "react"

import type { ShowInfo } from "~/app/show"
import { useLibrary } from "./library"
import type { StreamSource } from "./playback"

type Playing = {
	active: StreamSource | null
	recorded: ShowInfo | null
	// How many times the recording in hand has reached its end.
	run: number
	playing: boolean
}

/**
 * Plays what is lined up, one after another.
 *
 * Finding the next episode takes a moment, and the listener may do something
 * else in the meantime. Whatever they did wins: any change to what is playing
 * calls the search off.
 */
export function useQueue(
	now: Playing,
	lookUp: (url: string) => Promise<ShowInfo | null>,
	play: (show: ShowInfo) => void,
) {
	const { active, recorded, run, playing } = now
	const { library, updateLibrary } = useLibrary()
	const queue = useRef(library.queue)
	queue.current = library.queue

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

	/** Called as a recording ends. Marks the gap, so a sleep timer survives it. */
	const ending = useCallback(function () {
		if (queue.current.length > 0) {
			setMoving(true)
		}
	}, [])

	const finished = useRef({ recorded, run })
	// biome-ignore lint/correctness/useExhaustiveDependencies: any of these changing is the listener doing something
	useEffect(
		function () {
			const before = finished.current
			finished.current = { recorded, run }
			cancel()
			const ended = before.recorded === recorded && run > before.run
			if (ended && !playing && queue.current.length > 0) {
				void playNext()
			}
		},
		[active, recorded, run, playing],
	)

	return { moving, playNext, ending, cancel }
}
