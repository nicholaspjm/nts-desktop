import classnames from "classnames"
import type { NowPlaying } from "../lib/now-playing"
import type { PlayerStatus, StreamSource as Source } from "../lib/playback"
import { PlayButton } from "../play"
import css from "../shell.module.css"
import { STATUS_LABEL, clock } from "./shared"

type MiniProps = {
	now: NowPlaying
	source: Source | null
	// A recording's progress. Zero length means a live channel or a mixtape,
	// which has no end to count towards.
	position: number
	duration: number
	// Set only for a recording, and then it is the word to use for its state.
	statusLabel?: string
	status: PlayerStatus
	playing: boolean
	onToggle: () => void
	onExpand: () => void
	onClose: () => void
}

function miniTime(date: Date | null): string {
	if (!date) {
		return ""
	}
	return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
}

/**
 * The player this project started as.
 *
 * Deliberately a reconstruction of the original popup rather than a shrunken
 * version of the main window: full bleed artwork with the show printed over it,
 * the channel number in a white square that turns into a play button under the
 * cursor, and the whole header inverting while it is playing. That look is the
 * best thing the app inherited and it does not survive being made generic.
 *
 * Two things the original did not need. It was a menubar popup that closed when
 * it lost focus, so it had no way back and no close button; this is a window,
 * so it needs both, kept small and out of the artwork's way.
 *
 * The strip is the drag handle, since this mode has no title bar.
 */
export function MiniPlayer(props: MiniProps) {
	const {
		now,
		source,
		position,
		duration,
		statusLabel,
		status,
		playing,
		onToggle,
		onExpand,
		onClose,
	} = props

	// The original always had a channel number to print. A mixtape has none, so
	// it gets the play control on its own rather than a made-up digit.
	const channel = source?.kind === "channel" ? String(source.id) : ""

	// Only a recording has a length. Everything else here runs on, so the
	// broadcast window is the only time worth printing for it.
	const recording = duration > 0
	const times = recording
		? `${clock(position)} / ${clock(duration)}`
		: now.starts && now.ends
			? `${miniTime(now.starts)} – ${miniTime(now.ends)}`
			: ""
	// A recording is not live, and saying so over a show from the archive was
	// simply wrong: the status alone reads "Live" while a recording plays. The
	// red dot goes with it, since that is exactly what the dot means.
	const label =
		statusLabel ?? (status === "playing" ? "Live Now" : STATUS_LABEL[status])

	return (
		<div className={classnames(css.mini, { [css.miniPlaying]: playing })}>
			{now.image ? (
				<img src={now.image} className={css.miniImage} alt="" draggable={false} />
			) : (
				<div className={css.miniImage} />
			)}

			<button
				type="button"
				className={css.miniHeader}
				onClick={onToggle}
				aria-label={playing ? "Stop" : "Play"}
			>
				<div className={classnames(css.miniCh, { [css.miniChBare]: !channel })}>
					{channel}
					<PlayButton playing={playing} className={css.miniPlayGlyph} />
				</div>
				<div>
					<div className={css.miniLive}>
						{label}
						{statusLabel ? null : <span className={css.miniDot}>●</span>}
					</div>
					<div>{times}</div>
				</div>
			</button>

			<div className={css.miniWindowControls}>
				<button
					type="button"
					className={css.miniIcon}
					onClick={onExpand}
					aria-label="Back to the full window"
					title="Back to the full window"
				>
					<svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true">
						<path
							d="M6 2H2v4M10 14h4v-4"
							stroke="currentColor"
							strokeWidth="1.6"
							fill="none"
						/>
					</svg>
				</button>
				<button
					type="button"
					className={classnames(css.miniIcon, css.miniClose)}
					onClick={onClose}
					aria-label="Close"
					title="Close"
				>
					<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
						<path
							d="M2 2l8 8M10 2l-8 8"
							stroke="currentColor"
							strokeWidth="1.5"
							fill="none"
						/>
					</svg>
				</button>
			</div>

			{/* A recording has somewhere to get to, and the mini player had no way of
			    showing it. Deliberately a bare line rather than a control: there is
			    no room to scrub accurately at this size, and the window is draggable
			    everywhere else. */}
			{recording ? (
				<div className={css.miniProgress}>
					<div
						className={css.miniProgressFill}
						style={{
							width: `${Math.min(100, (position / duration) * 100)}%`,
						}}
					/>
				</div>
			) : null}

			<div className={css.miniFooter}>
				<div className={css.miniLocation}>{now.location}</div>
				<br />
				<span className={css.miniName}>{now.title}</span>
			</div>
		</div>
	)
}
