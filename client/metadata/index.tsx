import { useEffect } from "react"

import type { NowPlaying } from "~/client/lib/now-playing"
import { artwork } from "~/lib/media"

/**
 * What the system shows for this app: the window's title, and the card with the
 * media keys on it. `station` is "NTS 1", "NTS 2" or "NTS", and null when
 * nothing is on.
 */
export function useMetadata(station: string | null, now: NowPlaying) {
	const { title, subtitle } = now
	const image = artwork(now.image, 400)

	useEffect(
		function () {
			if (!station) {
				document.title = "NTS"
				navigator.mediaSession.metadata = null
				return
			}
			document.title = title === station ? station : `${station} - ${title}`
			navigator.mediaSession.metadata = new MediaMetadata({
				title,
				artist: subtitle,
				artwork: image ? [{ src: image, sizes: "400x400" }] : [],
			})
		},
		[station, title, subtitle, image],
	)
}
