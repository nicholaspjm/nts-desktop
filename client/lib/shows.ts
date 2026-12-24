import { useCallback, useEffect, useRef, useState } from "react"

import type { ShowInfo } from "~/app/show"
import { electron } from "../electron"
import type { Page } from "./pages"
import { useEvent } from "./use-event"

const KEEP = 30

/** One spelling for a show's address, whatever was pasted or clicked. */
export function showURL(url: string): string {
	return url
		.trim()
		.replace(/^(https?:\/\/)?(www\.)?nts\.live\//, "https://www.nts.live/")
		.replace(/[?#].*$/, "")
		.replace(/\/$/, "")
}

export const isEpisode = (url: string) => /\/shows\/[^/]+\/episodes\/[^/]+/.test(url)

/**
 * The details of every episode opened lately.
 *
 * Kept so going back is instant, and so an episode that is still loading can be
 * told apart from one that is not coming.
 */
export function useShows(page: Page, onOpening: (url: string) => void) {
	const [shows, setShows] = useState<Record<string, ShowInfo>>({})
	const [loading, setLoading] = useState<string | null>(null)
	const [failed, setFailed] = useState<string | null>(null)

	const latest = useRef(shows)
	latest.current = shows

	const keep = useCallback(function (show: ShowInfo) {
		setShows(function (known) {
			const { [showURL(show.url)]: _, ...others } = known
			const next = { ...others, [showURL(show.url)]: show }
			return Object.fromEntries(Object.entries(next).slice(-KEEP))
		})
	}, [])

	// Sent the moment the click is heard, before anything is fetched, so the
	// click visibly does something.
	useEvent("opening-show", function (url: string) {
		setFailed(null)
		setLoading(showURL(url))
		onOpening(showURL(url))
	})

	// The details are kept even if the listener has since gone elsewhere, but
	// nobody is dragged back to a show they gave up waiting for.
	useEvent("open-show", function (show: ShowInfo) {
		setLoading(null)
		keep(show)
	})

	useEvent("open-show-failed", function (url: string) {
		setLoading(null)
		setFailed(url ? showURL(url) : null)
	})

	const wanted = page.view === "episode" ? page.url : null
	const missing =
		wanted !== null && !shows[wanted] && loading !== wanted && failed !== wanted

	// Going back to one whose details have been let go of, or were never waited
	// for.
	useEffect(
		function () {
			if (missing && wanted) {
				electron.send("open-url", wanted)
			}
		},
		[missing, wanted],
	)

	/** The details without going to the page. Null when NTS cannot be reached. */
	const lookUp = useCallback(
		async function (url: string): Promise<ShowInfo | null> {
			const known = latest.current[showURL(url)]
			// One with no recording yet may have gained it since.
			if (known?.source) {
				return known
			}
			const show: ShowInfo | null = await electron.invoke("show-info", showURL(url))
			if (show) {
				keep(show)
			}
			return show
		},
		[keep],
	)

	return {
		show: wanted ? (shows[wanted] ?? null) : null,
		failed: wanted !== null && failed === wanted,
		lookUp,
	}
}
