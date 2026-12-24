/** The usage data described in docs/usage-data.md. Keep the two in step. */

import type { Preferences } from "./preferences"

export type UsageKind =
	| "session"
	| "view"
	| "use"
	| "listen"
	| "start"
	| "trouble"
	| "search"
	| "setting"
	| "milestone"

export type UsageEvent = {
	kind: UsageKind
	name: string
	seconds?: number
	value?: string
}

export type ProblemKind = "crash" | "hang" | "error" | "update-ok" | "update-failed"
export type ProblemArea =
	| "renderer"
	| "main"
	| "live"
	| "recording"
	| "cast"
	| "update"

const LIMIT = 300

/**
 * Takes anything personal out of an error message.
 *
 * Messages routinely carry file paths with a user name in them, and addresses
 * that name the show being played. What is left still says what went wrong.
 */
export function scrub(message: string): string {
	return message
		.split("\n")[0]
		.replace(/\b[a-z][a-z0-9+.-]*:\/\/\S+/gi, "<address>")
		.replace(/\b[a-z]:[\\/][^"'\n]*/gi, "<path>")
		.replace(
			/(^|[\s("'])(~|\/(users|home|var|private|tmp|applications)\b)\S*/gi,
			"$1<path>",
		)
		.replace(/\S+@\S+\.\S+/g, "<email>")
		.replace(/"[^"]*"|“[^”]*”|`[^`]*`|'[^']{2,}'/g, "<text>")
		.slice(0, LIMIT)
}

/** The file and line inside the app where an error happened, if one is named. */
export function whereFrom(stack: string | undefined): string {
	const match = /([\w.-]+\.(?:tsx?|c?js)):(\d+)(?::(\d+))?/.exec(
		(stack ?? "").split("\n").slice(1).join("\n"),
	)
	return match ? `${match[1]}:${match[2]}${match[3] ? `:${match[3]}` : ""}` : ""
}

/** The Monday a date's week starts on, in UTC, as a date string. */
export function weekOf(day: string): string {
	const date = new Date(`${day}T00:00:00Z`)
	date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7))
	return date.toISOString().slice(0, 10)
}

export type FirstFlags = {
	firstEver: boolean
	firstOfWeek: boolean
	firstOfMonth: boolean
}

/** Works out what makes this day's report the first of, from the last one sent. */
export function firsts(day: string, last: string | null): FirstFlags {
	return {
		firstEver: last === null,
		firstOfWeek: last === null || weekOf(last) !== weekOf(day),
		firstOfMonth: last === null || last.slice(0, 7) !== day.slice(0, 7),
	}
}

const onOff = (on: boolean) => (on ? "on" : "off")

/**
 * The settings worth knowing about, under the names the list uses. Spelled out
 * one by one, so a new setting is never sent by accident, and the audio output
 * is only ever the default or not: its name can be anything, a person's included.
 */
export function settingsOf(prefs: Preferences): Record<string, string> {
	return {
		"live-delivery": prefs.liveDelivery,
		"mixtape-format": prefs.mixtapeFormat,
		"output-device": prefs.outputDevice === "" ? "default" : "other",
		"follow-alert": onOff(prefs.followAlerts),
		"auto-update": onOff(prefs.autoUpdate),
		"play-on-open": onOff(prefs.playOnOpen),
		"keep-going": onOff(prefs.keepGoing),
		"moment-key": onOff(prefs.momentKey),
	}
}
