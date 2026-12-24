import fetch from "isomorphic-fetch"

import { artwork } from "~/lib/media"
import { type Tag, tags } from "~/lib/tags"

/**
 * A track, deliberately without its timing.
 *
 * The API hands back offset and duration for every track without asking who is
 * requesting them, but the NTS site shows those only to Supporters: the episode
 * page carries a promo offering to "unlock timestamps" for them. The artist and
 * title are public and appear in the page a logged out visitor is served.
 *
 * So the timings are not parsed here at all. Holding data the app has decided
 * not to display is how it ends up displayed later by accident.
 */
export type Track = {
	artist: string
	title: string
}

export type SourceType = "mixcloud" | "soundcloud"

export type ShowInfo = {
	// The show's own page, kept so the app can offer to open it. Everything else
	// here comes from the API, which does not include its own public URL.
	url: string
	name: string
	date: Date
	tracklist: Track[]
	location: string
	image: string
	genres: Tag[]
	moods: Tag[]
	// Missing until NTS uploads the recording, usually a day or so after it airs.
	source?: {
		url: string
		source: SourceType
	}
}

type Content = {
	name: string
	location_long: string
	media?: {
		background_large?: string
	}
	mixcloud: string
	audio_sources?: {
		url: string
		source: SourceType
	}[]
	broadcast: string
	genres: { id?: string; value?: string }[]
	moods: { id?: string; value?: string }[]
	embeds?: {
		tracklist?: {
			results?: { artist?: string; title?: string }[]
		}
	}
}

export async function show(url: string): Promise<ShowInfo> {
	const api = url.replace(
		/^(https?:\/\/)?(www\.)?nts\.live\//,
		"https://www.nts.live/api/v2/",
	)
	const resp = await fetch(api, {
		cache: "no-cache",
		signal: AbortSignal.timeout(20_000),
	})
	if (!resp.ok) {
		throw new Error(`NTS answered ${resp.status}`)
	}
	const content = (await resp.json()) as Content

	const { name, location_long, media, audio_sources, broadcast, embeds } = content

	return {
		// Normalised back to the public form: what arrives may be missing the
		// scheme or the www, and this is handed straight to a browser.
		url: url.replace(/^(https?:\/\/)?(www\.)?nts\.live\//, "https://www.nts.live/"),
		name,
		location: location_long,
		// Kept large on purpose: the detail banner is 847px wide, so 1270px on a
		// 1.5x display, and anything smaller is visibly soft. Only the host is
		// normalised, which is what lets the tile that was clicked to get here
		// supply an instant stand in while this loads.
		image: artwork(media?.background_large, 1600),
		date: new Date(broadcast),
		// Narrowed here rather than passed through, so the timings the API
		// volunteers never cross into the app at all.
		tracklist: (embeds?.tracklist?.results ?? []).map((track) => ({
			artist: track.artist ?? "",
			title: track.title ?? "",
		})),
		genres: tags(content.genres),
		moods: tags(content.moods),
		source: audio_sources?.[0],
	}
}
