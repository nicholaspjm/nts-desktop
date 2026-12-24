import { useCallback, useEffect, useState } from "react"

import { type Tag, tags } from "~/lib/tags"
import {
	type Paged,
	type RawResult,
	type Tile,
	fromResult,
	usePaged,
} from "./episodes"

/**
 * Browsing the NTS archive by mood and genre.
 *
 * The endpoints are undocumented and were found by reading the site's own
 * bundle, but they return JSON and allow cross-origin reads, so they can be
 * called straight from the renderer exactly as the search does.
 *
 * The filters were verified against a control request carrying a deliberately
 * nonsense parameter. That matters here: this API silently ignores parameters
 * it does not recognise and returns byte-identical results, so a filter that
 * looks accepted can be doing nothing at all. The control returned 87,594
 * episodes either way, while moods[]=sedative returned 2,208, which is what
 * proves these are real.
 */

const API = "https://www.nts.live/api/v2"

// The server caps a page at twelve however much is asked for, so asking for
// more just wastes the request. Verified: limit=100 returns twelve.
export const PAGE_SIZE = 12

export type { Tag }

export type Mood = Tag & {
	description: string
	image: string
}

export type Genre = Tag & {
	subgenres: Tag[]
}

export type Taxonomy = {
	moods: Mood[]
	genres: Genre[]
	loading: boolean
	error: boolean
}

export type ExploreFilters = {
	// One mood at most. Two moods is an AND, and since the moods are close to
	// opposites in places it usually returns nothing at all: sedative plus
	// nosebleed is zero results, which reads as a broken filter rather than an
	// honest empty set.
	mood: string | null
	// Several genres can be on at once, but they AND rather than OR: verified as
	// housetechno 27,146 and ukdance 5,201 giving 2,145 together, which is fewer
	// than either. So picking two narrows to the overlap rather than widening,
	// and the UI has to show the count or it reads as a broken filter.
	genres: string[]
}

type RawTag = { id?: string; name?: string }

/**
 * The mood and genre lists NTS itself offers.
 *
 * Fetched rather than hard-coded so the app follows NTS when they change them.
 * Ten moods and twenty genres, the genres carrying 442 subgenres between them.
 */
export function useTaxonomy(enabled: boolean): Taxonomy {
	const [state, setState] = useState<Taxonomy>({
		moods: [],
		genres: [],
		loading: true,
		error: false,
	})

	useEffect(
		function () {
			// Nothing is asked of NTS until someone opens the view. The app promises
			// to be light on their servers, and three requests at every launch for
			// a screen most sessions never visit is not that.
			if (!enabled) {
				return
			}

			let cancelled = false

			Promise.all([
				fetch(`${API}/moods`).then((r) => r.json()),
				fetch(`${API}/genres`).then((r) => r.json()),
			])
				.then(function ([moods, genres]) {
					if (cancelled) {
						return
					}
					setState({
						moods: (moods?.results ?? [])
							.filter((m: RawTag) => m.id && m.name)
							.map(
								(
									m: RawTag & {
										description?: string
										image?: Record<string, string>
									},
								) => ({
									id: m.id as string,
									name: m.name as string,
									description: m.description ?? "",
									image: m.image?.medium ?? m.image?.large ?? "",
								}),
							),
						genres: (genres?.results ?? [])
							.filter((g: RawTag) => g.id && g.name)
							.map((g: RawTag & { subgenres?: RawTag[] }) => ({
								id: g.id as string,
								name: g.name as string,
								subgenres: tags(g.subgenres),
							})),
						loading: false,
						error: false,
					})
				})
				.catch(function () {
					if (!cancelled) {
						setState({ moods: [], genres: [], loading: true, error: true })
					}
				})

			return function () {
				cancelled = true
			}
		},
		[enabled],
	)

	return state
}

function url(filters: ExploreFilters, offset: number): string {
	const params = new URLSearchParams()
	// Both are required. Without them the query is ignored entirely and the
	// endpoint returns unrelated results that look plausible.
	params.set("version", "2")
	params.append("types[]", "episode")
	params.set("limit", String(PAGE_SIZE))
	if (offset > 0) {
		params.set("offset", String(offset))
	}
	if (filters.mood) {
		params.append("moods[]", filters.mood)
	}
	for (const genre of filters.genres) {
		params.append("genres[]", genre)
	}
	return `${API}/search/episodes?${params.toString()}`
}

/**
 * A page at a time of the archive, newest first.
 *
 * The ordering is the API's own and was confirmed against the returned dates
 * rather than assumed, so nothing here sorts.
 */
export function useExplore(filters: ExploreFilters, enabled: boolean): Paged {
	// The filters arrive as a fresh object every render, so this watches these two
	// instead. Depending on the object would ask again on every render.
	const mood = filters.mood
	const genreKey = filters.genres.join(",")

	const load = useCallback(
		async function (offset: number, signal: AbortSignal) {
			const genres = genreKey ? genreKey.split(",") : []
			const response = await fetch(url({ mood, genres }, offset), { signal })
			if (!response.ok) {
				throw new Error(`NTS answered ${response.status}`)
			}
			const body = await response.json()
			return {
				tiles: ((body?.results ?? []) as RawResult[])
					.map(fromResult)
					.filter((t): t is Tile => t !== null),
				total: body?.metadata?.resultset?.count ?? 0,
			}
		},
		[mood, genreKey],
	)

	// Nothing is asked for until the page is actually opened.
	return usePaged(enabled ? load : null)
}
