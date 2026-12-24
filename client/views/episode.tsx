import classnames from "classnames"
import { useEffect, useState } from "react"
import type { ShowInfo as ArchiveShow } from "../../app/show"
import css from "../shell.module.css"
import { Tags, artLayers, clock } from "../shell/shared"

type ArchiveProps = {
	show: ArchiveShow | null
	// A show has been asked for and has not arrived yet. Distinct from show being
	// null, because opening a second show while reading a first would otherwise
	// leave the first one's details on screen looking like nothing happened.
	loading: boolean
	// Where opening this show came from, so the way back is the way in. The
	// archive is only ever arrived at from somewhere else: a search result, an
	// explore tile, or a pasted link.
	backLabel: string
	onBack: () => void
	// Asked for, but the embedded player has not reported back yet.
	starting: boolean
	// Zero unless this is the show that is loaded, so a show being read while
	// another plays does not show the other one's progress as its own.
	position: number
	duration: number
	onSeek: (seconds: number) => void
	playing: boolean
	onToggle: () => void
	onOriginal: (url: string) => void
}

/**
 * Copies one track's artist and title.
 *
 * The point of a tracklist is finding the record afterwards, and retyping what
 * is already on screen is the friction between the two. Confirms in place
 * rather than with a toast, so the answer sits next to the thing acted on.
 */
// A two hour show needs a bigger step than a song does.
const SKIP = 30

function CopyTrack(props: { text: string }) {
	const [done, setDone] = useState(false)

	useEffect(
		function () {
			if (!done) {
				return
			}
			const timer = setTimeout(() => setDone(false), 1400)
			return () => clearTimeout(timer)
		},
		[done],
	)

	return (
		<button
			type="button"
			className={css.copyTrack}
			title="Copy this track"
			aria-label={`Copy ${props.text}`}
			onClick={function () {
				navigator.clipboard.writeText(props.text).then(
					() => setDone(true),
					() => {},
				)
			}}
		>
			{done ? "Copied" : "Copy"}
		</button>
	)
}

/**
 * A show's tracklist, shared by the details screen and the full screen view.
 *
 * Deliberately without timings. The artists and titles are public, and appear
 * in the page a logged out visitor is served; the offsets are what NTS sells to
 * Supporters, so they are not parsed at all.
 */
export function Tracklist(props: { tracks: ArchiveShow["tracklist"] }) {
	const { tracks } = props

	if (!tracks || tracks.length === 0) {
		return null
	}

	return (
		<section className={css.tracklist}>
			<h2 className={css.heading}>Tracklist</h2>
			{tracks.map(function (track, i) {
				return (
					<div key={`${track.artist}-${track.title}-${i}`} className={css.row}>
						<span className={css.rowIndex}>{String(i + 1).padStart(2, "0")}</span>
						<span className={css.rowName}>
							{track.artist ? `${track.artist} - ` : ""}
							{track.title}
						</span>
						<CopyTrack
							text={track.artist ? `${track.artist} - ${track.title}` : track.title}
						/>
					</div>
				)
			})}
		</section>
	)
}

type TransportProps = {
	position: number
	duration: number
	onSeek: (seconds: number) => void
}

/**
 * Skip back, scrub, skip forward.
 *
 * Shown for anything with audio, not only once it is playing. The length is
 * unknown until the player has loaded, which does not happen until playback
 * starts, so waiting on it meant a recording had no visible transport at all
 * until after it began. It sits disabled and reading --:-- until the length
 * arrives, rather than 0:00, which read as a broken control rather than one
 * waiting on a length.
 */
export function Transport(props: TransportProps) {
	const { position, duration, onSeek } = props
	const unknown = duration === 0

	return (
		<div className={css.transport}>
			<button
				type="button"
				className={css.skip}
				disabled={unknown}
				onClick={() => onSeek(Math.max(0, position - SKIP))}
				title={`Back ${SKIP} seconds`}
				aria-label={`Back ${SKIP} seconds`}
			>
				{`- ${SKIP}s`}
			</button>

			<span className={css.scrubTime}>{unknown ? "--:--" : clock(position)}</span>
			<input
				className={css.transportRange}
				type="range"
				disabled={unknown}
				min={0}
				max={Math.max(1, Math.floor(duration))}
				step={1}
				value={Math.min(position, Math.floor(duration))}
				aria-label="Seek"
				onChange={(e) => onSeek(Number(e.target.value))}
			/>
			<span className={css.scrubTime}>{unknown ? "--:--" : clock(duration)}</span>

			<button
				type="button"
				className={css.skip}
				disabled={unknown}
				onClick={() => onSeek(Math.min(Math.floor(duration), position + SKIP))}
				title={`Forward ${SKIP} seconds`}
				aria-label={`Forward ${SKIP} seconds`}
			>
				{`+ ${SKIP}s`}
			</button>
		</div>
	)
}

/** A show's own page, and wherever its audio is hosted. */
export function SourceLinks(props: {
	show: ArchiveShow
	onOpen: (url: string) => void
}) {
	const { show, onOpen } = props
	const source = show.source

	return (
		<>
			{show.url ? (
				<button
					type="button"
					className={css.button}
					onClick={() => onOpen(show.url)}
				>
					Open on NTS
				</button>
			) : null}
			{source ? (
				<button
					type="button"
					className={css.button}
					onClick={() => onOpen(source.url)}
				>
					Open on {source.source === "mixcloud" ? "Mixcloud" : "SoundCloud"}
				</button>
			) : null}
		</>
	)
}

export function ArchiveView(props: ArchiveProps) {
	const {
		show,
		loading,
		playing,
		starting,
		position,
		duration,
		onSeek,
		onToggle,
		onOriginal,
		backLabel,
		onBack,
	} = props

	// Checked before the show, so opening a second show while reading a first
	// replaces the details rather than leaving the old ones up. Keeping the way
	// back available matters: waiting is exactly when someone changes their mind.
	if (loading) {
		return (
			<>
				<button type="button" className={css.backLink} onClick={onBack}>
					← {backLabel}
				</button>
				<p className={css.empty}>Loading show…</p>
			</>
		)
	}

	if (!show) {
		return <p className={css.empty}>No archive show loaded. Find one in Search.</p>
	}

	return (
		<>
			<button type="button" className={css.backLink} onClick={onBack}>
				← {backLabel}
			</button>
			{/* The same layout a mixtape uses. The artwork used to run the full width
			    of the window, which pushed Play below the bottom of it. */}
			<article className={css.detail}>
				<div
					className={css.detailArt}
					style={show.image ? { backgroundImage: artLayers(show.image) } : undefined}
				/>
				<div className={css.detailBody}>
					<h1 className={css.detailTitle}>{show.name}</h1>
					<div className={css.cardMeta}>
						<span>
							{new Date(show.date).toLocaleDateString([], {
								day: "numeric",
								month: "long",
								year: "numeric",
							})}
						</span>
						{show.location ? <span>{show.location}</span> : null}
					</div>
					<Tags genres={show.genres} moods={show.moods} maxGenres={6} maxMoods={3} />
					{show.source ? null : (
						<p className={css.detailSub}>
							There is no recording of this one yet. NTS usually adds it after the
							show has aired.
						</p>
					)}
					<div className={css.cardActions}>
						{show.source ? (
							<button
								type="button"
								className={classnames(css.button, {
									[css.buttonActive]: playing,
									[css.buttonWaiting]: starting,
								})}
								onClick={onToggle}
							>
								{playing ? "Stop" : "Play"}
							</button>
						) : null}
						<SourceLinks show={show} onOpen={onOriginal} />
					</div>
					{show.source ? (
						<Transport position={position} duration={duration} onSeek={onSeek} />
					) : null}
				</div>
			</article>

			<Tracklist tracks={show.tracklist} />
		</>
	)
}
