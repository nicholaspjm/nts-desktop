import type { ShowInfo } from "~/app/show"
import type { Moment } from "~/lib/library"
import { artwork } from "~/lib/media"
import type { Info } from "./live"
import type { NowPlaying } from "./now-playing"
import type { StreamSource } from "./playback"

// How far behind the studio each way of listening is, in seconds.
const BEHIND = { hls: 60, direct: 2 }

// Whatever was worth saving began a little before the key was pressed.
const LEAD = 20

type Playing = {
	now: NowPlaying
	active: StreamSource | null
	recording: ShowInfo | null
	position: number
	live: Info | null
	delivery: "hls" | "direct"
}

/** What is being heard right now, as something to come back to. */
export function momentFrom(playing: Playing, at = new Date()): Moment | null {
	const { now, active, recording, position, live, delivery } = playing
	const base = {
		id: `${at.getTime()}`,
		at: at.toISOString(),
		title: now.title,
		image: artwork(now.image, 400),
	}

	if (recording) {
		return { ...base, from: "Archive", url: recording.url, position, live: false }
	}
	if (!active) {
		return null
	}
	if (active.kind === "mixtape") {
		return { ...base, from: "Mixtape", url: "", position: null, live: false }
	}

	const show = (active.id === 1 ? live?.channel1 : live?.channel2)?.now
	if (!show) {
		return null
	}
	const into = (at.getTime() - show.starts.getTime()) / 1000 - BEHIND[delivery]
	return {
		...base,
		from: `NTS ${active.id}`,
		url: show.url,
		position: Math.max(0, Math.round(into)),
		live: true,
	}
}

export const startOf = (moment: Moment) => Math.max(0, (moment.position ?? 0) - LEAD)
