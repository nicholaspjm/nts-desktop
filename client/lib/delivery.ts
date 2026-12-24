import { useEffect, useState } from "react"

import type { PlayerStatus } from "./playback"
import { reportProblem } from "./usage"

type Delivery = "hls" | "direct"

// Longer than the buffer takes to refill after an ordinary drop.
const SILENT_FOR = 60_000

/**
 * How to fetch the channel that is on.
 *
 * The buffered stream and the plain one come from different addresses, and
 * either can be down by itself. After a minute of silence with the internet
 * working, the other one is tried. Stopping, or changing channel, goes back to
 * the buffered one, so nothing that is playing well is ever interrupted for it.
 */
export function useDelivery(
	channel: 1 | 2 | null,
	preferred: Delivery,
	status: PlayerStatus,
	// Nothing to be learned from silence while offline or casting.
	skip: boolean,
): Delivery {
	const [plainFor, setPlainFor] = useState<1 | 2 | null>(null)
	const plain = channel !== null && plainFor === channel

	useEffect(
		function () {
			if (plainFor !== null && plainFor !== channel) {
				setPlainFor(null)
			}
		},
		[plainFor, channel],
	)

	const silent =
		channel !== null && preferred === "hls" && !skip && status !== "playing"
	useEffect(
		function () {
			if (!silent) {
				return
			}
			const timer = setTimeout(function () {
				if (!plain) {
					reportProblem("live", "buffered stream silent, trying the plain one")
				}
				setPlainFor(plain ? null : channel)
			}, SILENT_FOR)
			return () => clearTimeout(timer)
		},
		[silent, plain, channel],
	)

	return plain ? "direct" : preferred
}
