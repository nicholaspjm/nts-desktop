/**
 * What a listener has chosen to keep.
 *
 * Shared by the two halves of the app: the interface changes it and the main
 * process stores it.
 */

/** An episode, with enough to show a tile without asking NTS again. */
export type Episode = {
	url: string
	title: string
	date: string
	location: string
	image: string
}

export type FollowedShow = {
	alias: string
	name: string
	image: string
	at: string
}

export type SavedEpisode = Episode & { at: string }

/** How far into a recording someone got. */
export type Place = SavedEpisode & { position: number; duration: number }

export type Moment = {
	id: string
	at: string
	title: string
	// "NTS 1", "Archive" or the mixtape's name.
	from: string
	image: string
	// The episode's page. Empty for a mixtape, which has none.
	url: string
	// Seconds into the show. Null for a mixtape, which has no beginning.
	position: number | null
	live: boolean
}

export type Library = {
	shows: FollowedShow[]
	episodes: SavedEpisode[]
	places: Place[]
	moments: Moment[]
	queue: Episode[]
	searches: string[]
}

export const empty = (): Library => ({
	shows: [],
	episodes: [],
	places: [],
	moments: [],
	queue: [],
	searches: [],
})

// Places and searches are kept for convenience and nobody curates them, so the
// oldest fall off. What someone chose to save is never trimmed.
const PLACES = 100
const SEARCHES = 8

// Close enough to either end that starting from the top is what is wanted.
const MARGIN = 30

type Saved = Record<string, unknown>

const list = (value: unknown, key: string): Saved[] =>
	Array.isArray(value)
		? value.filter((x) => x && typeof x === "object" && typeof x[key] === "string")
		: []

/** Makes a library out of whatever was on disk, dropping only what is broken. */
export function clean(raw: unknown): Library {
	const data = (raw && typeof raw === "object" ? raw : {}) as Saved
	return {
		shows: list(data.shows, "alias") as unknown as FollowedShow[],
		episodes: list(data.episodes, "url") as unknown as SavedEpisode[],
		places: (list(data.places, "url") as unknown as Place[])
			.filter((p) => p.position > 0 && p.duration > 0)
			.slice(0, PLACES),
		moments: list(data.moments, "id") as unknown as Moment[],
		queue: list(data.queue, "url") as unknown as Episode[],
		searches: Array.isArray(data.searches)
			? data.searches.filter((s) => typeof s === "string").slice(0, SEARCHES)
			: [],
	}
}

/** Two libraries as one. Where both have something, the first one's is used. */
export function combine(a: Library, b: Library): Library {
	function join<T>(first: T[], second: T[], key: (item: T) => string): T[] {
		const known = new Set(first.map(key))
		return [...first, ...second.filter((item) => !known.has(key(item)))]
	}
	return clean({
		shows: join(a.shows, b.shows, (s) => s.alias),
		episodes: join(a.episodes, b.episodes, (e) => e.url),
		places: join(a.places, b.places, (p) => p.url),
		moments: join(a.moments, b.moments, (m) => m.id),
		queue: join(a.queue, b.queue, (e) => e.url),
		searches: join(a.searches, b.searches, (s) => s),
	})
}

const now = () => new Date().toISOString()

export const isSaved = (lib: Library, url: string) =>
	lib.episodes.some((e) => e.url === url)
export const isFollowed = (lib: Library, alias: string) =>
	lib.shows.some((s) => s.alias === alias)
export const isQueued = (lib: Library, url: string) =>
	lib.queue.some((e) => e.url === url)

export function toggleSaved(lib: Library, episode: Episode): Library {
	return {
		...lib,
		episodes: isSaved(lib, episode.url)
			? lib.episodes.filter((e) => e.url !== episode.url)
			: [{ ...episode, at: now() }, ...lib.episodes],
	}
}

export function toggleFollow(lib: Library, show: Omit<FollowedShow, "at">): Library {
	return {
		...lib,
		shows: isFollowed(lib, show.alias)
			? lib.shows.filter((s) => s.alias !== show.alias)
			: [{ ...show, at: now() }, ...lib.shows],
	}
}

export function toggleQueued(lib: Library, episode: Episode): Library {
	return {
		...lib,
		queue: isQueued(lib, episode.url)
			? lib.queue.filter((e) => e.url !== episode.url)
			: [...lib.queue, episode],
	}
}

export function moveInQueue(lib: Library, url: string, by: -1 | 1): Library {
	const from = lib.queue.findIndex((e) => e.url === url)
	const to = from + by
	if (from < 0 || to < 0 || to >= lib.queue.length) {
		return lib
	}
	const queue = [...lib.queue]
	;[queue[from], queue[to]] = [queue[to], queue[from]]
	return { ...lib, queue }
}

/** Where to pick a recording up from, or zero to start it at the top. */
export function placeIn(lib: Library, url: string): number {
	return lib.places.find((p) => p.url === url)?.position ?? 0
}

export function rememberPlace(
	lib: Library,
	episode: Episode,
	position: number,
	duration: number,
): Library {
	const places = lib.places.filter((p) => p.url !== episode.url)
	const worthKeeping =
		duration > 0 && position >= MARGIN && position <= duration - MARGIN
	if (!worthKeeping) {
		return places.length === lib.places.length ? lib : { ...lib, places }
	}
	return {
		...lib,
		places: [{ ...episode, position, duration, at: now() }, ...places].slice(
			0,
			PLACES,
		),
	}
}

export function forgetPlace(lib: Library, url: string): Library {
	return lib.places.some((p) => p.url === url)
		? { ...lib, places: lib.places.filter((p) => p.url !== url) }
		: lib
}

export function rememberSearch(lib: Library, query: string): Library {
	const text = query.trim()
	if (text.length < 2 || lib.searches[0] === text) {
		return lib
	}
	const others = lib.searches.filter((s) => s.toLowerCase() !== text.toLowerCase())
	return { ...lib, searches: [text, ...others].slice(0, SEARCHES) }
}
