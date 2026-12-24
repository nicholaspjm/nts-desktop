import classnames from "classnames"
import { useEffect } from "react"
import type { ShowInfo as ArchiveShow } from "../../app/show"
import type { SleepTimer } from "../lib/controls"
import type { NowPlaying } from "../lib/now-playing"
import type { PlayerStatus } from "../lib/playback"
import type { StreamHealth, StreamProbe } from "../lib/stream-info"
import css from "../shell.module.css"
import { SourceLinks, Tracklist, Transport } from "../views/episode"
import {
	type OnTag,
	STATUS_LABEL,
	StatusDot,
	Tags,
	fullArtLayers,
	isMac,
	time,
} from "./shared"
import { SleepButton } from "./sleep-button"
import { StreamPanel } from "./stream-panel"

type FullProps = {
	now: NowPlaying
	probe: StreamProbe | null
	probeLoading: boolean
	health: StreamHealth
	detailed: boolean
	onDetailed: (detailed: boolean) => void
	sleep: SleepTimer
	outputSampleRate: number | null
	// While a device holds the stream nothing is decoded here, so any statement
	// about the local output would describe a path the audio is not taking.
	casting: boolean
	// The archive show playing, if one is. An archive show comes from an embedded
	// player rather than a stream, so the stream diagnostics describe nothing
	// that is happening: its tracklist is what there is to say about it.
	archive: ArchiveShow | null
	// Set only for a recording, and then it is the word to use for its state.
	statusLabel?: string
	// Where a recording has got to, and how long it is. Zero length means there
	// is nothing to scrub: a live channel or a mixtape has no end.
	position: number
	duration: number
	onSeek: (seconds: number) => void
	// Opens a URL in the browser. An archive show has two worth offering, its
	// own NTS page and the host the audio actually plays from.
	onOpenUrl: (url: string) => void
	status: PlayerStatus
	playing: boolean
	volume: number
	onToggle: () => void
	onVolume: (volume: number) => void
	onShowPage: (alias: string) => void
	onTag: OnTag
	onClose: () => void
}

export function FullScreen(props: FullProps) {
	const {
		now,
		statusLabel,
		position,
		duration,
		onSeek,
		probe,
		probeLoading,
		health,
		detailed,
		onDetailed,
		sleep,
		outputSampleRate,
		casting,
		archive,
		onOpenUrl,
		status,
		playing,
		volume,
		onToggle,
		onVolume,
		onShowPage,
		onTag,
		onClose,
	} = props

	useEffect(
		function () {
			function onKey(evt: KeyboardEvent) {
				if (evt.key === "Escape") {
					onClose()
				}
			}
			document.addEventListener("keydown", onKey)
			return () => document.removeEventListener("keydown", onKey)
		},
		[onClose],
	)

	return (
		<div className={css.full}>
			<div className={css.fullBackdrop} />
			<div className={classnames(css.fullTop, { [css.fullTopMac]: isMac })}>
				<button
					type="button"
					className={css.iconButton}
					aria-label="Close full screen"
					onClick={onClose}
				>
					<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
						<path
							d="M3 10 L8 5 L13 10"
							stroke="currentColor"
							fill="none"
							strokeWidth="1.5"
						/>
					</svg>
				</button>
			</div>

			<div className={css.fullBody}>
				<div
					className={css.fullArt}
					style={
						now.image ? { backgroundImage: fullArtLayers(now.image) } : undefined
					}
				/>
				<div className={css.fullInfo}>
					<div className={css.fullStatus}>
						<StatusDot status={status} />
						{statusLabel ?? STATUS_LABEL[status]}
					</div>
					<h1 className={css.fullTitle}>{now.title}</h1>
					<div className={css.fullMeta}>
						{now.starts && now.ends ? (
							<span>
								{time(now.starts)} - {time(now.ends)}
							</span>
						) : null}
						<span>{now.subtitle}</span>
					</div>
					{now.description ? (
						<p className={css.fullDesc}>{now.description}</p>
					) : null}
					<Tags
						genres={now.genres}
						moods={now.moods}
						maxGenres={6}
						maxMoods={3}
						onTag={onTag}
					/>
					<div className={css.fullControls}>
						<button type="button" className={css.button} onClick={onToggle}>
							{playing ? "Stop" : "Play"}
						</button>
						{archive ? <SourceLinks show={archive} onOpen={onOpenUrl} /> : null}
						{now.showAlias ? (
							<button
								type="button"
								className={css.button}
								onClick={() => onShowPage(now.showAlias)}
							>
								All episodes
							</button>
						) : null}
						<input
							className={css.volume}
							type="range"
							min={0}
							max={1}
							step={0.01}
							value={volume}
							aria-label="Volume"
							onChange={(e) => onVolume(Number(e.target.value))}
						/>
						<SleepButton sleep={sleep} playing={playing} />
					</div>

					{/* Only a recording has an end to scrub towards. A live channel and a
					    mixtape run on, so the transport stays out of the way entirely
					    rather than sitting there disabled. */}
					{duration > 0 ? (
						<Transport position={position} duration={duration} onSeek={onSeek} />
					) : null}

					{/* An archive show has no stream to report on. Its tracklist is the
					    thing worth having here, and it is the same one the details
					    screen shows rather than a second copy. */}
					{archive ? (
						<Tracklist tracks={archive.tracklist} />
					) : (
						<StreamPanel
							probe={probe}
							loading={probeLoading}
							health={health}
							status={status}
							detailed={detailed}
							onDetailed={onDetailed}
							outputSampleRate={outputSampleRate}
							casting={casting}
						/>
					)}
				</div>
			</div>
		</div>
	)
}
