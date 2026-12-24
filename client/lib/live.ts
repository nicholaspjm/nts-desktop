import { useCallback, useEffect, useRef, useState } from "react"
import { FETCH_LIMIT, retryIn } from "./retry"
import { useEvent } from "./use-event"

import { artwork } from "~/lib/media"
import { type Tag, tags } from "~/lib/tags"
import { decodeEntities } from "~/lib/text"

export type ChannelInfo = {
	now: ShowInfo
	next: ShowInfo | null
	// now + next..next17, so the full ~18 slot schedule the API already returns
	// on every poll and which used to be thrown away.
	schedule: ShowInfo[]
}

export type ShowInfo = {
	name: string
	starts: Date
	ends: Date
	location: string
	image: string
	description: string
	genres: Tag[]
	moods: Tag[]
	showAlias: string
	episodeAlias: string
	// The episode on nts.live, or empty if the slot does not name one.
	url: string
	// Whether there is a recording already, which there is for most repeats.
	recorded: boolean
}

/** A channel is null while NTS has no usable schedule for it. */
export type Info = {
	channel1: ChannelInfo | null
	channel2: ChannelInfo | null
}
export type InfoState = {
	loading: boolean
	// Whether the first request is over with, whichever way it went.
	answered: boolean
	data: Info | null
	error: Error | null
}

type LiveOptions = {
	signal?: AbortSignal
}

// now, next, next2 … next17
const SLOTS = [
	"now",
	"next",
	...Array.from({ length: 16 }, (_, i) => `next${i + 2}`),
]

export async function live(options: LiveOptions): Promise<Info> {
	const resp = await fetch("https://www.nts.live/api/v2/live", {
		cache: "no-cache",
		signal: options.signal,
	})

	const content = await resp.json()

	const info = {
		channel1: channel(content.results?.[0]),
		channel2: channel(content.results?.[1]),
	}
	if (!info.channel1 && !info.channel2) {
		throw new Error("no schedule for either channel")
	}
	return info
}

type ChannelData = Record<string, ShowData | undefined>

function channel(data: ChannelData | undefined): ChannelInfo | null {
	const schedule: ShowInfo[] = []
	for (const slot of SLOTS) {
		const entry = data?.[slot]
		if (!entry) {
			continue
		}
		try {
			schedule.push(simplify(entry))
		} catch {
			// The API is undocumented and occasionally has a slot with missing
			// embeds. Skip it rather than blanking the whole channel.
		}
	}

	if (schedule.length === 0) {
		return null
	}

	return result({
		now: schedule[0],
		next: schedule[1] ?? null,
		schedule,
	})
}

const over = (info: ChannelInfo) => info.now.ends.getTime() <= Date.now()

/** Moves on to the show that is on now, however many have finished since. */
function result(info: ChannelInfo): ChannelInfo {
	const now = Date.now()
	const at = info.schedule.findIndex((show) => show.ends.getTime() > now)
	if (at < 1) {
		return info
	}

	const schedule = info.schedule.slice(at)
	return { now: schedule[0], next: schedule[1] ?? null, schedule }
}

/** What was known about a channel already, for as long as it is still true. */
function stillOn(info: ChannelInfo | null | undefined): ChannelInfo | null {
	const current = info ? result(info) : null
	return current && !over(current) ? current : null
}

type RawTag = { id?: string; value?: string }

// Only `now` and `next` carry embedded details. The later slots (next2 … next17)
// are real schedule entries but arrive with just a title, a start and an end,
// and an empty `embeds` object.
type ShowData = {
	broadcast_title?: string
	start_timestamp: string
	end_timestamp: string
	links?: { rel?: string; href?: string }[]
	embeds?: {
		details?: {
			name?: string
			description?: string
			location_long?: string
			show_alias?: string
			episode_alias?: string
			genres?: RawTag[]
			moods?: RawTag[]
			media?: {
				background_large?: string
			}
			audio_sources?: unknown[]
		}
	}
}

function simplify(data: ShowData): ShowInfo {
	const details = data.embeds?.details

	const name = details?.name ?? data.broadcast_title
	if (!name) {
		throw new Error("show has no title")
	}

	// Every slot links to its episode, including the later ones that carry no
	// details, which is what lets a row in the schedule open the show.
	const link = data.links?.find((l) => l.rel === "details")?.href ?? ""
	const url = link.replace("/api/v2/shows/", "/shows/")

	return {
		name: decodeEntities(name),
		url: url.startsWith("https://www.nts.live/shows/") ? url : "",
		location: details?.location_long ?? "",
		// The home card is 419px wide, so 628px on a 1.5x display. background_large
		// is 1600x1600 and 135KB, which is most of why the home page artwork was
		// slow to appear. 800 covers it, at 55KB. The same URL is reused by the
		// now playing bar, the full screen art and the mini player, so one
		// download serves all four rather than each sizing itself perfectly and
		// fetching separately.
		image: artwork(details?.media?.background_large, 800),
		description: details?.description ?? "",
		genres: tags(details?.genres),
		moods: tags(details?.moods),
		showAlias: details?.show_alias ?? "",
		episodeAlias: details?.episode_alias ?? "",
		recorded: (details?.audio_sources?.length ?? 0) > 0,
		starts: new Date(data.start_timestamp),
		ends: new Date(data.end_timestamp),
	}
}

type Options = {
	skip?: boolean
}

export function useLiveInfo(options: Options): InfoState {
	const [state, setState] = useState<InfoState>({
		loading: true,
		answered: false,
		data: null,
		error: null,
	})
	const abort = useRef<AbortController | null>(null)
	const failures = useRef(0)
	// When the schedule is next to be asked for, by the clock on the wall.
	const due = useRef(Number.POSITIVE_INFINITY)

	const load = useCallback(async function () {
		abort.current?.abort()
		// Held locally rather than read back off the ref. Both checks below used
		// to test abort.current, which by then is whichever controller the NEWEST
		// call installed, not this one. So a superseded load saw "not aborted",
		// fell through, and wrote its own outcome over a load still in flight:
		// the splash would disappear onto an empty live view and an AbortError
		// would be recorded although nothing had actually failed. Two loads at
		// once is routine, since opening the window starts one.
		const controller = new AbortController()
		abort.current = controller

		setState((state) => ({ ...state, loading: true, error: null }))

		// A request made as the computer wakes can be left waiting for good, and
		// nothing else is asked for while one is in flight.
		let late = false
		const limit = setTimeout(function () {
			late = true
			controller.abort()
		}, FETCH_LIMIT)

		try {
			const data = await live({ signal: controller.signal })
			if (controller.signal.aborted) {
				return
			}
			setState((state) => ({
				loading: false,
				answered: true,
				data: {
					channel1: data.channel1 ?? stillOn(state.data?.channel1),
					channel2: data.channel2 ?? stillOn(state.data?.channel2),
				},
				error: null,
			}))
		} catch (err) {
			if (controller.signal.aborted && !late) {
				return
			}
			// Keep whatever we last had on screen rather than blanking the app.
			setState((state) => ({
				...state,
				loading: false,
				answered: true,
				error: err instanceof Error ? err : new Error(String(err)),
			}))
		} finally {
			clearTimeout(limit)
		}
	}, [])

	useEffect(
		function () {
			if (options.skip) {
				return
			}

			load()
		},
		[load, options.skip],
	)

	const next = useCallback(
		function () {
			setState(function (state) {
				if (!state.data) {
					return state
				}
				const { data } = state
				const channel1 = data.channel1 && result(data.channel1)
				const channel2 = data.channel2 && result(data.channel2)
				// The same object when nothing moved on, so a retry redraws nothing.
				return channel1 === data.channel1 && channel2 === data.channel2
					? state
					: { ...state, data: { channel1, channel2 } }
			})
			load()
		},
		[load],
	)

	useEffect(
		function () {
			// Whatever comes of the request in flight runs this again.
			if (options.skip || state.loading) {
				return
			}

			const channels = [state.data?.channel1, state.data?.channel2]
			const ends = channels.map((c) => c?.now.ends.getTime() ?? 0)
			const known = ends.filter((time) => time > Date.now())
			// When the next show starts, if that is known.
			const soonest = Math.min(...known) - Date.now() + 500

			// Without this a failed request after the computer woke left an old show
			// on screen as the one on now, and nothing asked again.
			let wait = soonest
			if (state.error || known.length < channels.length) {
				wait = Math.min(soonest, retryIn(failures.current))
				failures.current += 1
			} else {
				failures.current = 0
			}

			due.current = Date.now() + wait
			const t = setTimeout(next, wait)
			return function () {
				due.current = Number.POSITIVE_INFINITY
				clearTimeout(t)
			}
		},
		[next, state.data, state.error, state.loading, options.skip],
	)

	// A timer stands still while the computer sleeps, so the one above can go off
	// hours late. This notices within half a minute of waking.
	useEffect(
		function () {
			const check = setInterval(function () {
				if (Date.now() > due.current + 2000) {
					next()
				}
			}, 30_000)
			return () => clearInterval(check)
		},
		[next],
	)

	useEvent("open", async function () {
		load()
	})

	return {
		loading: state.loading,
		answered: state.answered,
		data: state.data,
		error: state.error,
	}
}
