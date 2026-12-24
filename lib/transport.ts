/** What is on, as the tray menu shows it. */
export type Transport = {
	playing: boolean
	title: string
	channel: 1 | 2 | null
	// Whether there is a moment to save.
	saveable: boolean
	// What each channel has on now. Empty until the schedule has loaded.
	onAir: [string, string]
}

/** What the tray menu and the shortcut can ask for. */
export type Command =
	| "toggle"
	| "channel-1"
	| "channel-2"
	| "save-moment"
	| "save-moment-key"

/** Saves the moment from any app. Three modifiers, to stay out of other apps' way. */
export const MOMENT_KEY = "CommandOrControl+Alt+Shift+M"
