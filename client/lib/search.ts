import { useCallback, useEffect, useMemo, useState } from "react"

import {
	type Paged,
	type RawResult,
	type Tile,
	fromResult,
	usePaged,
} from "./episodes"

export type SearchResult = Tile
export type SortOrder = "relevance" | "newest" | "oldest"

export type SearchState = Paged & {
	// Whether anything has been asked for yet, as opposed to found.
	asked: boolean
}

const DEBOUNCE = 350
const SHORTEST = 2
const PAGE = 24

/**
 * Searches the NTS archive.
 *
 * The endpoint is undocumented but returns JSON and allows cross-origin reads,
 * so it can be called straight from the renderer, unlike the audio streams.
 */
export function useSearch(query: string): SearchState {
	const typed = query.trim()
	const [text, setText] = useState("")

	// Don't fire a request per keystroke.
	useEffect(
		function () {
			const timer = setTimeout(() => setText(typed), DEBOUNCE)
			return () => clearTimeout(timer)
		},
		[typed],
	)

	const searching = text.length >= SHORTEST
	const load = useCallback(
		async function (offset: number, signal: AbortSignal) {
			// `version=2` and an explicit `types[]` are both required. Without
			// them the endpoint ignores the query entirely and hands back a
			// recent-episodes feed, which would make this box quietly lie.
			const params = new URLSearchParams({
				q: text,
				version: "2",
				offset: String(offset),
				limit: String(PAGE),
				"types[]": "episode",
			})
			const response = await fetch(`https://www.nts.live/api/v2/search?${params}`, {
				signal,
			})
			if (!response.ok) {
				throw new Error(`NTS answered ${response.status}`)
			}
			const body = await response.json()
			return {
				tiles: ((body.results ?? []) as RawResult[])
					.map(fromResult)
					.filter((t): t is Tile => t !== null),
				total: body.metadata?.resultset?.count ?? 0,
			}
		},
		[text],
	)

	const paged = usePaged(searching ? load : null, PAGE)
	return useMemo(
		function () {
			const waiting = typed.length >= SHORTEST && typed !== text
			return {
				...paged,
				tiles: searching ? paged.tiles : [],
				hasMore: searching && paged.hasMore,
				asked: typed.length >= SHORTEST,
				loading: waiting || (searching && paged.loading),
				error: searching && paged.error,
			}
		},
		[paged, searching, typed, text],
	)
}

/**
 * Sorts results client side.
 *
 * The endpoint accepts no sort parameter: sort, order and every variant are
 * ignored and return identical results. So this reorders what has
 * been loaded so far, not the whole archive.
 */
export function sortResults(
	results: SearchResult[],
	order: SortOrder,
): SearchResult[] {
	if (order === "relevance") {
		return results
	}

	const withTime = results.map(function (result) {
		const time = Date.parse(result.date)
		return { result, time: Number.isNaN(time) ? 0 : time }
	})

	withTime.sort((a, b) => (order === "newest" ? b.time - a.time : a.time - b.time))
	return withTime.map((x) => x.result)
}

/** True for anything that looks like an NTS archive show link. */
export function isShowURL(value: string): boolean {
	return /^https?:\/\/(www\.)?nts\.live\/shows\/.+/.test(value.trim())
}
