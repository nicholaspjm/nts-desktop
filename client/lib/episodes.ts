import { useCallback, useEffect, useRef, useState } from "react"

import type { ShowInfo } from "~/app/show"
import type { Episode, FollowedShow } from "~/lib/library"
import { artwork } from "~/lib/media"
import { type Tag, tags } from "~/lib/tags"
import { decodeEntities } from "~/lib/text"

const API = "https://www.nts.live/api/v2"
const SITE = "https://www.nts.live"
const PAGE = 12

/** An episode as a tile shows it. */
export type Tile = Episode & { genres: Tag[]; moods: Tag[] }

export type ShowPage = {
	alias: string
	name: string
	description: string
	image: string
	location: string
	frequency: string
}

export type Paged = {
	tiles: Tile[]
	total: number
	loading: boolean
	loadingMore: boolean
	error: boolean
	hasMore: boolean
	loadMore: () => void
}

type RawTag = { id?: string; name?: string; value?: string }

export type RawResult = {
	title?: string
	local_date?: string
	location?: string
	article?: { path?: string }
	image?: Record<string, string>
	genres?: RawTag[]
	moods?: RawTag[]
}

type RawEpisode = {
	name?: string
	broadcast?: string
	location_long?: string
	show_alias?: string
	episode_alias?: string
	media?: Record<string, string>
	genres?: RawTag[]
	moods?: RawTag[]
}

/** "22 Dec 2026", the way NTS writes dates in its own search results. */
export function shortDate(value: string | Date | undefined): string {
	const date = new Date(value ?? "")
	return Number.isNaN(date.getTime())
		? ""
		: date.toLocaleDateString("en-GB", {
				day: "2-digit",
				month: "short",
				year: "numeric",
			})
}

/**
 * A result from search, explore or "similar".
 *
 * Anything that is not a show episode cannot be opened here, so it is dropped
 * instead of becoming a tile that goes nowhere.
 */
export function fromResult(raw: RawResult): Tile | null {
	const path = raw.article?.path
	if (!path || !path.startsWith("/shows/")) {
		return null
	}
	const image = raw.image ?? {}
	return {
		title: decodeEntities(raw.title ?? "Untitled"),
		url: `${SITE}${path}`,
		date: raw.local_date ?? "",
		location: raw.location ?? "",
		// Tiles are 200px square, so 300px on a 1.5x display. medium_large is
		// 800x800 and 55KB each, and a grid holds twelve of them.
		image: artwork(
			image.medium_large ?? image.medium ?? image.large ?? image.small,
			400,
		),
		genres: tags(raw.genres),
		moods: tags(raw.moods),
	}
}

/** The same thing from the endpoints that describe episodes in full. */
export function fromEpisode(raw: RawEpisode): Tile | null {
	if (!raw.show_alias || !raw.episode_alias) {
		return null
	}
	return {
		title: decodeEntities(raw.name ?? "Untitled"),
		url: `${SITE}/shows/${raw.show_alias}/episodes/${raw.episode_alias}`,
		date: shortDate(raw.broadcast),
		location: raw.location_long ?? "",
		image: artwork(raw.media?.background_large ?? raw.media?.picture_large, 400),
		genres: tags(raw.genres),
		moods: tags(raw.moods),
	}
}

export function fromShow(show: ShowInfo): Episode {
	return {
		url: show.url,
		title: show.name,
		date: shortDate(show.date),
		location: show.location,
		image: artwork(show.image, 400),
	}
}

/** The show an episode belongs to, from its address. */
export function showAlias(url: string): string {
	return /\/shows\/([^/?#]+)/.exec(url)?.[1] ?? ""
}

type Page = { tiles: Tile[]; total: number }

const present = (tile: Tile | null): tile is Tile => tile !== null

// Going back to a page should be instant, and should not ask NTS again for what
// was on screen a minute ago.
const FOR = 10 * 60 * 1000
const MOST = 40

class Remembered<T> {
	private items = new Map<string, { value: T; at: number }>()

	get(key: string): T | null {
		const item = this.items.get(key)
		return item && Date.now() - item.at < FOR ? item.value : null
	}
	set(key: string, value: T) {
		this.items.delete(key)
		this.items.set(key, { value, at: Date.now() })
		if (this.items.size > MOST) {
			this.items.delete(this.items.keys().next().value as string)
		}
	}
	clear() {
		this.items.clear()
	}
}

const answers = new Remembered<any>()
const lists = new Remembered<{ tiles: Tile[]; total: number; offset: number }>()

/** For tests, which each start with nothing remembered. */
export function forgetEverything() {
	answers.clear()
	lists.clear()
}

async function get(path: string, signal?: AbortSignal) {
	const response = await fetch(`${API}${path}`, { signal })
	if (!response.ok) {
		throw new Error(`NTS answered ${response.status}`)
	}
	return response.json()
}

async function remembered(path: string, signal?: AbortSignal) {
	const known = answers.get(path)
	if (known) {
		return known
	}
	const body = await get(path, signal)
	answers.set(path, body)
	return body
}

async function episodePage(path: string, at: number, signal: AbortSignal) {
	const body = await get(`${path}?limit=${PAGE}&offset=${at}`, signal)
	const tiles = (body.results ?? []).map(fromEpisode).filter(present)
	return { tiles, total: body.metadata?.resultset?.count ?? tiles.length }
}

/**
 * A list that arrives a page at a time.
 *
 * `load` must keep its identity while it means the same list: a new one starts
 * again from the top. Null means there is nothing to ask for yet.
 */
export function usePaged(
	load: ((offset: number, signal: AbortSignal) => Promise<Page>) | null,
	size = PAGE,
	// Given to a list worth picking up where it was left.
	key?: string,
): Paged {
	const [state, setState] = useState(function () {
		const known = key ? lists.get(key) : null
		return {
			tiles: known?.tiles ?? ([] as Tile[]),
			total: known?.total ?? 0,
			loading: !known,
			loadingMore: false,
			error: false,
		}
	})
	const shown = useRef(state.tiles)
	shown.current = state.tiles
	const offset = useRef((key && lists.get(key)?.offset) || 0)
	const controller = useRef<AbortController | null>(null)

	const fetchAt = useCallback(
		function (at: number) {
			if (!load) {
				return
			}
			controller.current?.abort()
			const mine = new AbortController()
			controller.current = mine
			setState((s) =>
				at === 0
					? { tiles: [], total: 0, loading: true, loadingMore: false, error: false }
					: { ...s, loadingMore: true, error: false },
			)
			load(at, mine.signal).then(
				function (page) {
					if (mine.signal.aborted) {
						return
					}
					// NTS adds shows while a list is being read, which shifts the pages
					// along and repeats the last one.
					const before = at === 0 ? [] : shown.current
					const known = new Set(before.map((t) => t.url))
					const tiles = [...before, ...page.tiles.filter((t) => !known.has(t.url))]
					const { total } = page
					offset.current = at + size
					if (key) {
						lists.set(key, { tiles, total, offset: offset.current })
					}
					setState({
						tiles,
						total,
						loading: false,
						loadingMore: false,
						error: false,
					})
				},
				function () {
					if (!mine.signal.aborted) {
						setState((s) => ({
							...s,
							loading: false,
							loadingMore: false,
							error: true,
						}))
					}
				},
			)
		},
		[load, size, key],
	)

	useEffect(
		function () {
			const known = key ? lists.get(key) : null
			if (known) {
				offset.current = known.offset
				setState({ ...known, loading: false, loadingMore: false, error: false })
			} else {
				fetchAt(0)
			}
			return () => controller.current?.abort()
		},
		[fetchAt, key],
	)

	const { loading, loadingMore } = state
	const loadMore = useCallback(
		function () {
			if (!loading && !loadingMore) {
				fetchAt(offset.current)
			}
		},
		[fetchAt, loading, loadingMore],
	)

	return {
		...state,
		hasMore: state.tiles.length > 0 && offset.current < state.total,
		loadMore,
	}
}

export function useShowPage(alias: string): {
	show: ShowPage | null
	error: boolean
	episodes: Paged
} {
	const [state, setState] = useState<{ show: ShowPage | null; error: boolean }>({
		show: null,
		error: false,
	})

	useEffect(
		function () {
			const controller = new AbortController()
			setState({ show: null, error: false })
			remembered(`/shows/${encodeURIComponent(alias)}`, controller.signal).then(
				(body) =>
					setState({
						error: false,
						show: {
							alias,
							name: decodeEntities(body.name ?? alias),
							description: body.description ?? "",
							image: artwork(
								body.media?.background_large ?? body.media?.picture_large,
								800,
							),
							location: body.location_long ?? "",
							frequency: (body.frequency ?? "").trim(),
						},
					}),
				() => {
					if (!controller.signal.aborted) {
						setState({ show: null, error: true })
					}
				},
			)
			return () => controller.abort()
		},
		[alias],
	)

	const load = useCallback(
		(at: number, signal: AbortSignal) =>
			episodePage(`/shows/${encodeURIComponent(alias)}/episodes`, at, signal),
		[alias],
	)
	return { ...state, episodes: usePaged(load, PAGE, `show ${alias}`) }
}

/** Episodes NTS thinks are like this one. */
export async function similarTo(url: string, signal?: AbortSignal): Promise<Tile[]> {
	const path = url.replace(SITE, "")
	if (!path.startsWith("/shows/")) {
		return []
	}
	const body = await remembered(`${path}/similar`, signal)
	return (body.results ?? [])
		.map(fromResult)
		.filter(present)
		.filter((t: Tile) => t.url !== url)
}

export function useSimilar(url: string): Tile[] {
	const [tiles, setTiles] = useState<Tile[]>([])

	useEffect(
		function () {
			setTiles([])
			const controller = new AbortController()
			similarTo(url, controller.signal).then(setTiles, () => {})
			return () => controller.abort()
		},
		[url],
	)

	return tiles
}

export type Collection = "nts-picks" | "recently-added"

export function useCollection(name: Collection): Paged {
	const load = useCallback(
		(at: number, signal: AbortSignal) =>
			episodePage(`/collections/${name}`, at, signal),
		[name],
	)
	return usePaged(load, PAGE, name)
}

const FRESH = 30 * 24 * 60 * 60 * 1000
const EVERY = 6 * 60 * 60 * 1000
const AT_ONCE = 4

/**
 * The newest episode of each followed show, if it is from the last month.
 *
 * Asked for a few at a time and a few times a day. Following forty shows should
 * not mean forty requests landing on NTS together.
 */
export function useNewEpisodes(shows: FollowedShow[]): Tile[] {
	const [found, setFound] = useState<{ tile: Tile; at: number }[]>([])
	const aliases = shows.map((s) => s.alias).join(",")

	useEffect(
		function () {
			if (!aliases) {
				setFound([])
				return
			}
			const controller = new AbortController()

			async function look() {
				const left = aliases.split(",")
				const next: { tile: Tile; at: number }[] = []
				async function worker() {
					for (let alias = left.shift(); alias; alias = left.shift()) {
						try {
							const body = await get(
								`/shows/${alias}/episodes?limit=1&offset=0`,
								controller.signal,
							)
							const raw = body.results?.[0] as RawEpisode | undefined
							const tile = raw && fromEpisode(raw)
							const at = Date.parse(raw?.broadcast ?? "")
							if (tile && Date.now() - at < FRESH) {
								next.push({ tile, at })
							}
						} catch {
							// One show not answering is no reason to lose the others.
						}
					}
				}
				await Promise.all(Array.from({ length: AT_ONCE }, worker))
				if (!controller.signal.aborted) {
					setFound(next.sort((a, b) => b.at - a.at))
				}
			}

			look()
			const timer = setInterval(look, EVERY)
			return function () {
				clearInterval(timer)
				controller.abort()
			}
		},
		[aliases],
	)

	return found.map((f) => f.tile)
}
