import { useEffect, useState } from "react"

import { artwork } from "~/lib/media"
import { FETCH_LIMIT, retryIn } from "./retry"

// NTS "Infinite Mixtapes": continuous music-only streams built from resident and
// guest shows. There are ~16 of them and the app previously had no support at
// all, despite them being the same kind of stream as the live channels.
export type Mixtape = {
	alias: string
	title: string
	subtitle: string
	description: string
	image: string
	icon: string
	stream: string
	// AAC over HLS. At a matched bitrate AAC is generally cleaner than MP3, and
	// this is the only alternative NTS actually publishes.
	streamAac: string
}

export type MixtapesState = {
	loading: boolean
	data: Mixtape[]
	error: Error | null
}

type MixtapeData = {
	mixtape_alias: string
	title: string
	subtitle: string
	description: string
	audio_stream_endpoint: string
	audio_stream_endpoint_hls_aac?: string
	media?: {
		picture_medium_large?: string
		picture_large?: string
		picture_medium?: string
		picture_small?: string
		icon_white?: string
	}
}

function simplify(data: MixtapeData): Mixtape {
	const media = data.media ?? {}
	return {
		alias: data.mixtape_alias,
		title: data.title,
		subtitle: data.subtitle,
		description: data.description,
		// Left at 800: this one URL feeds both the 200px tile and the 300px detail
		// art, which needs 450px, so shrinking it would soften the detail view to
		// speed up a grid. Only the host is normalised.
		image: artwork(
			media.picture_medium_large ??
				media.picture_large ??
				media.picture_medium ??
				media.picture_small,
		),
		icon: media.icon_white ?? "",
		stream: data.audio_stream_endpoint,
		streamAac: data.audio_stream_endpoint_hls_aac ?? "",
	}
}

export async function mixtapes(signal?: AbortSignal): Promise<Mixtape[]> {
	const resp = await fetch("https://www.nts.live/api/v2/mixtapes", { signal })
	const content = await resp.json()
	const found = (content.results ?? [])
		.map(simplify)
		.filter((m: Mixtape) => m.stream)
	if (found.length === 0) {
		throw new Error("no mixtapes in the answer")
	}
	return found
}

/** Asks until there is an answer, which then lasts as long as the app is open. */
export function useMixtapes(offline: boolean): MixtapesState {
	const [state, setState] = useState<MixtapesState>({
		loading: true,
		data: [],
		error: null,
	})

	const done = state.data.length > 0
	useEffect(
		function () {
			if (offline || done) {
				return
			}
			let closed = false
			let failures = 0
			let timer: ReturnType<typeof setTimeout>
			let controller: AbortController

			async function ask() {
				controller = new AbortController()
				const { signal } = controller
				const limit = setTimeout(() => controller.abort(), FETCH_LIMIT)
				try {
					const data = await mixtapes(signal)
					if (!closed) {
						setState({ loading: false, data, error: null })
					}
				} catch (err) {
					if (!closed) {
						setState({ loading: false, data: [], error: err as Error })
						timer = setTimeout(ask, retryIn(failures))
						failures += 1
					}
				} finally {
					clearTimeout(limit)
				}
			}
			ask()

			return function () {
				closed = true
				controller.abort()
				clearTimeout(timer)
			}
		},
		[offline, done],
	)

	return state
}
