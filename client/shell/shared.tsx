import classnames from "classnames"
import { artwork } from "~/lib/media"
import type { AudioOutput } from "../lib/outputs"
import type { PlayerStatus, StreamSource as Source } from "../lib/playback"
import css from "../shell.module.css"

/**
 * Full screen art at its sharpest, over whatever is already on screen.
 *
 * The live views deliberately fetch 800px artwork, which is right for a 419px
 * home card but soft blown up to nearly half the height of a large display. So
 * full screen asks for the 1600px one and lays the 800px one underneath, which
 * is already cached from the card that was on screen a moment ago. The result
 * fills immediately and sharpens rather than starting empty. When the source is
 * already 1600 both layers are the same URL, which costs nothing.
 */
export function fullArtLayers(url: string): string {
	return `url(${artwork(url, 1600)}), url(${url})`
}

/**
 * The sharp banner with the small version painted underneath it.
 *
 * The detail banner is 847px wide, so it wants the 1600px image, and that takes
 * about two seconds to arrive. The tile that was clicked to get here has already
 * loaded the 400px version of the very same picture and it is still cached, so
 * putting that underneath fills the space immediately and the sharp one replaces
 * it the moment it lands. Earlier layers sit on top in CSS, so the large one is
 * listed first.
 */
export function artLayers(url: string): string {
	return `url(${url}), url(${artwork(url, 400)})`
}

export type View =
	| "live"
	| "explore"
	| "mixtapes"
	| "schedule"
	| "search"
	| "archive"
	| "history"
	| "settings"

export type MenuAction =
	| "schedule"
	| "explore"
	| "reload"
	| "quit"
	| "report-problem"
	| "open-releases"
	| "open-logs"

export type WindowAction = "minimize" | "maximize" | "close" | "mini"

export function sameSource(a: Source | null, b: Source | null): boolean {
	if (!a || !b) {
		return false
	}
	if (a.kind === "channel" && b.kind === "channel") {
		return a.id === b.id
	}
	if (a.kind === "mixtape" && b.kind === "mixtape") {
		return a.alias === b.alias
	}
	return false
}

// macOS draws its own traffic lights into the inset title bar, so the app must
// not draw a second set of window controls there.
export const isMac = navigator.userAgent.includes("Mac OS X")

export function time(date: Date): string {
	return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
}

/** A genre or mood, as either a bare name or the API's own id and name pair. */
export type TagLike = string | { id: string; name: string }

function tagKey(tag: TagLike): string {
	return typeof tag === "string" ? tag : tag.id
}

function tagName(tag: TagLike): string {
	return typeof tag === "string" ? tag : tag.name
}

type TagsProps = {
	genres?: TagLike[]
	moods?: TagLike[]
	// Genres run to a dozen on some shows, and a card is not the place for all
	// of them. Moods are capped separately because there are only ten in total
	// and an episode rarely carries more than two.
	maxGenres?: number
	maxMoods?: number
}

/**
 * Genres and moods, rendered the same way wherever they appear.
 *
 * The full screen view and the live card had grown their own copies of this,
 * with different caps and only one of them showing moods at all, so the same
 * show described itself differently depending on where you looked at it.

 *
 * Moods are dimmer than genres on purpose. A genre says what the music is and
 * is worth reading; a mood is NTS's own editorial framing and is closer to a
 * label than a fact.
 */
export function Tags(props: TagsProps) {
	const { genres = [], moods = [], maxGenres = 6, maxMoods = 3 } = props

	if (genres.length === 0 && moods.length === 0) {
		return null
	}

	return (
		<div className={css.tags}>
			{genres.slice(0, maxGenres).map((tag) => (
				<span key={tagKey(tag)} className={css.tag}>
					{tagName(tag)}
				</span>
			))}
			{moods.slice(0, maxMoods).map((tag) => (
				<span key={tagKey(tag)} className={classnames(css.tag, css.tagMood)}>
					{tagName(tag)}
				</span>
			))}
		</div>
	)
}

export const STATUS_LABEL: Record<PlayerStatus, string> = {
	idle: "Stopped",
	connecting: "Connecting",
	playing: "Live",
	reconnecting: "Reconnecting",
	failed: "Stream unavailable",
}

/** The contents of an output picker, shared so the two cannot drift apart. */
export function OutputOptions(props: { outputs: AudioOutput[] }) {
	return (
		<>
			<option value="">System default</option>
			{props.outputs
				.filter((o) => o.id !== "default")
				.map((o) => (
					<option key={o.id} value={o.id}>
						{o.label}
					</option>
				))}
		</>
	)
}

export function StatusDot(props: { status: PlayerStatus }) {
	return (
		<span
			className={classnames(css.dot, {
				[css.dotPlaying]: props.status === "playing",
				[css.dotWarn]:
					props.status === "connecting" || props.status === "reconnecting",
				[css.dotError]: props.status === "failed",
			})}
		/>
	)
}

/** Seconds as m:ss, or h:mm:ss once a show runs past the hour. */
export function clock(seconds: number): string {
	const whole = Math.max(0, Math.floor(seconds))
	const h = Math.floor(whole / 3600)
	const m = Math.floor((whole % 3600) / 60)
	const sec = String(whole % 60).padStart(2, "0")
	return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`
}
