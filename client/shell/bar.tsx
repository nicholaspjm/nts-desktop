import classnames from "classnames"
import type { SleepTimer } from "../lib/controls"
import type { NowPlaying } from "../lib/now-playing"
import type { PlayerStatus, StreamSource as Source } from "../lib/playback"
import type { StreamHealth, StreamProbe } from "../lib/stream-info"
import { used } from "../lib/usage"
import css from "../shell.module.css"
import { Bookmark, KeepGoing, Next } from "./icons"
import { STATUS_LABEL, StatusDot, clock, sameSource } from "./shared"
import { SleepButton } from "./sleep-button"

type BarProps = {
	sleep: SleepTimer
	now: NowPlaying
	probe: StreamProbe | null
	status: PlayerStatus
	playing: boolean
	volume: number
	muted: boolean
	source: Source | null
	onChannel: (id: 1 | 2) => void
	health: StreamHealth
	// Only meaningful for archive shows, which have an end. A live stream has no
	// length, so zero means no scrub bar rather than a bar stuck at zero.
	position: number
	duration: number
	onSeek: (seconds: number) => void
	// Given only when there is a page to go to, which is archive shows. A live
	// channel is already the thing on screen.
	onOpenPlaying?: () => void
	// Loaded but stopped. Kept on screen rather than cleared, dimmed so it does
	// not read as playing.
	paused?: boolean
	// Overrides the word for the current state. An archive show waiting on an
	// embedded player is loading rather than connecting: there is no stream to
	// connect to, and the distinction is the app's own elsewhere.
	statusLabel?: string
	onToggle: () => void
	onVolume: (volume: number) => void
	onMute: () => void
	onExpand: () => void
	// Null when nothing is on, so there is no moment to save.
	onMoment: (() => void) | null
	// Null when nothing is lined up.
	onNext: (() => void) | null
	// Only while a recording is loaded, since nothing else comes to an end.
	keepGoing: { on: boolean; toggle: () => void } | null
}

export function NowPlayingBar(props: BarProps) {
	const {
		now,
		sleep,
		probe,
		status,
		playing,
		volume,
		muted,
		source,
		onChannel,
		health,
		position,
		duration,
		onSeek,
		onOpenPlaying,
		paused,
		statusLabel,
		onToggle,
		onVolume,
		onMute,
		onExpand,
		onMoment,
		onNext,
		keepGoing,
	} = props
	const { title, subtitle, image } = now

	// Compact, and only ever what the frames proved.
	const measured = probe?.measured
	const codec = measured
		? measured.codec.includes("Layer III")
			? "MP3"
			: measured.codec.includes("AAC") || measured.codec.includes("mp4a")
				? "AAC"
				: measured.codec
		: null
	const format = measured
		? [
				`${measured.bitrate} kbps`,
				codec,
				measured.sampleRate
					? `${(measured.sampleRate / 1000).toFixed(1)} kHz`
					: null,
			]
				.filter(Boolean)
				.join(" · ")
		: null

	return (
		<div className={classnames(css.bar, { [css.barPaused]: paused })}>
			<button
				type="button"
				className={css.barArtButton}
				aria-label="Show full screen"
				onClick={onExpand}
				style={image ? { backgroundImage: `url(${image})` } : undefined}
			>
				{/* A stopped show stays on screen, so the artwork has to say which
				    of the two states it is in without being read. */}
				{paused ? (
					<span className={css.barPausedMark}>
						<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
							<rect x="4" y="3" width="3" height="10" fill="currentColor" />
							<rect x="9" y="3" width="3" height="10" fill="currentColor" />
						</svg>
					</span>
				) : null}
				<span className={css.barExpand}>
					<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
						<path
							d="M3 10 L8 5 L13 10"
							stroke="currentColor"
							fill="none"
							strokeWidth="1.5"
						/>
					</svg>
				</span>
			</button>
			<div className={css.barText}>
				{onOpenPlaying ? (
					<button
						type="button"
						className={classnames(css.barTitle, css.barTitleLink)}
						onClick={onOpenPlaying}
						title="Open this show"
					>
						{title}
					</button>
				) : (
					<div className={css.barTitle}>{title}</div>
				)}
				<div className={css.barSub}>{subtitle}</div>
			</div>
			{/* Only for something with an end. A live stream has no length, so this
			    stays out of the way entirely rather than sitting at zero. */}
			{duration > 0 ? (
				<div className={css.scrub}>
					<span className={css.scrubTime}>{clock(position)}</span>
					<input
						className={css.scrubRange}
						type="range"
						min={0}
						max={Math.floor(duration)}
						step={1}
						value={Math.min(position, Math.floor(duration))}
						aria-label="Seek"
						onChange={function (e) {
							used("seek")
							onSeek(Number(e.target.value))
						}}
					/>
					<span className={css.scrubTime}>{clock(duration)}</span>
				</div>
			) : null}

			<div className={css.barStream}>
				{/* A show from an embedded player has no stream to describe, and
				    saying so is noise: that it is playing is already on screen. */}
				{statusLabel ? null : (
					<div className={css.barFormat}>{format ?? "No stream"}</div>
				)}
				<div className={css.barStreamSub}>
					<StatusDot status={status} />
					{statusLabel ?? STATUS_LABEL[status]}
					{status === "playing" && !statusLabel
						? ` · ${health.buffered.toFixed(1)}s buffered`
						: ""}
				</div>
			</div>

			<div className={css.barChannels}>
				{([1, 2] as const).map(function (id) {
					const on = sameSource(source, { kind: "channel", id })
					return (
						<button
							key={id}
							type="button"
							className={classnames(css.chip, { [css.chipActive]: on })}
							onClick={() => onChannel(id)}
							title={`Channel ${id}`}
						>
							{id}
						</button>
					)
				})}
			</div>

			{/* Pulses while something has been asked for but has not started. The
			    label still says Stop, because stopping is still what it does. */}
			<button
				type="button"
				className={classnames(css.button, {
					[css.buttonWaiting]: playing && status === "connecting",
				})}
				onClick={onToggle}
			>
				{playing ? "Stop" : "Play"}
			</button>

			{onNext ? (
				<button
					type="button"
					className={classnames(css.iconButton, css.barIcon)}
					onClick={onNext}
					aria-label="Play the next in the queue"
					title="Play the next in the queue"
				>
					<Next />
				</button>
			) : null}

			{keepGoing ? (
				<button
					type="button"
					className={classnames(css.iconButton, css.barIcon, {
						[css.barIconOn]: keepGoing.on,
					})}
					onClick={keepGoing.toggle}
					aria-label="Keep going"
					aria-pressed={keepGoing.on}
					title={
						keepGoing.on
							? "Keep going is on: a similar show plays when this one ends"
							: "Keep going: play a similar show when this one ends"
					}
				>
					<KeepGoing />
				</button>
			) : null}

			<button
				type="button"
				className={classnames(css.iconButton, css.barIcon)}
				disabled={!onMoment}
				onClick={onMoment ?? undefined}
				aria-label="Save this moment"
				title="Save this moment (S)"
			>
				<Bookmark />
			</button>

			<button
				type="button"
				className={css.iconButton}
				onClick={onMute}
				aria-label={muted ? "Unmute" : "Mute"}
				title={muted ? "Unmute" : "Mute"}
			>
				<svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true">
					<path d="M3 6h2.5L9 3v10L5.5 10H3z" fill="currentColor" />
					{muted ? (
						<path
							d="M11 6l3.5 4M14.5 6L11 10"
							stroke="currentColor"
							strokeWidth="1.3"
							fill="none"
						/>
					) : (
						<path
							d="M11.4 5.6a3.4 3.4 0 0 1 0 4.8"
							stroke="currentColor"
							strokeWidth="1.3"
							fill="none"
						/>
					)}
				</svg>
			</button>

			<input
				className={css.volume}
				type="range"
				min={0}
				max={1}
				step={0.01}
				value={muted ? 0 : volume}
				aria-label="Volume"
				onChange={(e) => onVolume(Number(e.target.value))}
			/>

			<SleepButton sleep={sleep} playing={playing} />
		</div>
	)
}
