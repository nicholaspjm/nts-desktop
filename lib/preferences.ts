/** Every setting, and what each starts as. Shared by both halves of the app. */
export type Preferences = {
	volume: number
	// Chosen audio output. Empty means the system default.
	outputDevice: string
	// Preferred mixtape delivery: the direct MP3, or AAC over HLS.
	mixtapeFormat: "mp3" | "aac"
	// How live channels are fetched. "hls" buffers tens of seconds and rides out
	// network trouble; "direct" is the raw stream, roughly two seconds behind
	// live but with almost no cushion.
	liveDelivery: "hls" | "direct"
	// Download new versions in the background, to go in on the next quit.
	autoUpdate: boolean
	// Start the last live channel as soon as the app opens.
	playOnOpen: boolean
	lastChannel: 1 | 2
	// Say when a followed show comes on air.
	followAlerts: boolean
	// Play something similar when a recording ends and nothing is lined up.
	keepGoing: boolean
	// Save the moment from any app, with the shortcut in lib/transport.ts.
	momentKey: boolean
	// Anonymous counts, and the detailed usage that is only sent on a yes. See
	// docs/usage-data.md.
	counts: boolean
	usage: "ask" | "yes" | "no"
	// Nothing is counted until the note explaining it has been on screen.
	noticeSeen: boolean
}

export const defaults: Preferences = {
	volume: 0.8,
	outputDevice: "",
	mixtapeFormat: "mp3",
	liveDelivery: "hls",
	autoUpdate: true,
	playOnOpen: false,
	lastChannel: 1,
	followAlerts: true,
	keepGoing: false,
	momentKey: true,
	counts: true,
	usage: "ask",
	noticeSeen: false,
}
