import type { ShowInfo as ArchiveShow } from "~/app/show"
import type { Tag } from "~/lib/tags"
import type { Info } from "./live"
import type { Mixtape } from "./mixtapes"
import type { StreamSource } from "./playback"

export type NowPlaying = {
	title: string
	subtitle: string
	image: string
	description: string
	genres: (string | Tag)[]
	moods: (string | Tag)[]
	location: string
	showAlias: string
	starts: Date | null
	ends: Date | null
}

const NOTHING: NowPlaying = {
	title: "Nothing playing",
	subtitle: "Pick a channel or a mixtape",
	image: "",
	description: "",
	genres: [],
	moods: [],
	location: "",
	showAlias: "",
	starts: null,
	ends: null,
}

/** What the bar, the full screen view and the mini player all describe. */
export function describe(
	active: StreamSource | null,
	recording: ArchiveShow | null,
	mixtape: Mixtape | null,
	live: Info | null,
): NowPlaying {
	// Also when it is paused. A show that has been stopped is still the thing
	// loaded, and saying "Nothing playing" threw away what the listener had chosen
	// and where they had got to.
	if (recording) {
		return {
			...NOTHING,
			title: recording.name,
			subtitle: recording.location ? `Archive · ${recording.location}` : "Archive",
			image: recording.image,
			genres: recording.genres,
			moods: recording.moods,
			location: recording.location,
		}
	}

	if (!active) {
		return NOTHING
	}

	if (active.kind === "mixtape") {
		return {
			...NOTHING,
			title: mixtape?.title ?? "Mixtape",
			subtitle: mixtape?.subtitle ?? "Infinite Mixtape",
			image: mixtape?.image ?? "",
			description: mixtape?.description ?? "",
		}
	}

	const onAir = (active.id === 1 ? live?.channel1 : live?.channel2)?.now
	return {
		title: onAir?.name ?? `Channel ${active.id}`,
		subtitle: onAir?.location
			? `NTS ${active.id} - ${onAir.location}`
			: `NTS ${active.id}`,
		image: onAir?.image ?? "",
		description: onAir?.description ?? "",
		genres: onAir?.genres ?? [],
		moods: onAir?.moods ?? [],
		location: onAir?.location ?? "",
		showAlias: onAir?.showAlias ?? "",
		starts: onAir?.starts ?? null,
		ends: onAir?.ends ?? null,
	}
}
