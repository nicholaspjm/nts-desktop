import classnames from "classnames"

import {
	type Moment,
	forgetPlace,
	moveInQueue,
	toggleFollow,
	toggleQueued,
} from "~/lib/library"
import type { HistoryEntry } from "../lib/controls"
import { useNewEpisodes } from "../lib/episodes"
import { useLibrary } from "../lib/library"
import type { LibraryTab } from "../lib/pages"
import css from "../shell.module.css"
import { clock } from "../shell/shared"
import { EpisodeGrid, Tabs } from "../shell/tiles"
import { HistoryView } from "./history"

type Props = {
	tab: LibraryTab
	onTab: (tab: LibraryTab) => void
	onOpen: (url: string) => void
	onShow: (alias: string) => void
	onPlayQueue: () => void
	onMoment: (moment: Moment) => void
	history: HistoryEntry[]
	onClearHistory: () => void
}

const TABS: { id: LibraryTab; label: string }[] = [
	{ id: "favourites", label: "Favourites" },
	{ id: "queue", label: "Up next" },
	{ id: "moments", label: "Moments" },
	{ id: "history", label: "History" },
]

export function LibraryView(props: Props) {
	const { tab } = props
	return (
		<>
			<Tabs label="Library" tabs={TABS} current={tab} onTab={props.onTab} />
			{tab === "favourites" ? (
				<Favourites onOpen={props.onOpen} onShow={props.onShow} />
			) : null}
			{tab === "queue" ? (
				<UpNext onOpen={props.onOpen} onPlay={props.onPlayQueue} />
			) : null}
			{tab === "moments" ? <Moments onMoment={props.onMoment} /> : null}
			{tab === "history" ? (
				<HistoryView
					entries={props.history}
					onOpen={props.onOpen}
					onClear={props.onClearHistory}
				/>
			) : null}
		</>
	)
}

function Favourites(props: {
	onOpen: (url: string) => void
	onShow: (alias: string) => void
}) {
	const { library, updateLibrary } = useLibrary()
	const { shows, episodes } = library

	if (shows.length === 0 && episodes.length === 0) {
		return (
			<p className={css.empty}>
				Nothing saved yet. Press the heart on an episode, or Follow on a show's page.
			</p>
		)
	}

	return (
		<>
			{shows.length > 0 ? (
				<section className={css.block}>
					<h2 className={css.heading}>Shows you follow</h2>
					{shows.map((show) => (
						<div key={show.alias} className={css.row}>
							<button
								type="button"
								className={css.rowLink}
								onClick={() => props.onShow(show.alias)}
							>
								{show.name}
							</button>
							<button
								type="button"
								className={css.panelToggle}
								aria-label={`Stop following ${show.name}`}
								onClick={() => updateLibrary((lib) => toggleFollow(lib, show))}
							>
								Unfollow
							</button>
						</div>
					))}
				</section>
			) : null}
			{episodes.length > 0 ? (
				<section className={css.block}>
					<h2 className={css.heading}>Episodes</h2>
					<EpisodeGrid episodes={episodes} onOpen={props.onOpen} />
				</section>
			) : null}
		</>
	)
}

function UpNext(props: { onOpen: (url: string) => void; onPlay: () => void }) {
	const { library, updateLibrary } = useLibrary()
	const { queue } = library

	if (queue.length === 0) {
		return (
			<p className={css.empty}>
				Nothing lined up. Add episodes with the list button on their artwork, and
				they play one after another.
			</p>
		)
	}

	return (
		<>
			<div className={css.panelHead}>
				<span className={css.heading}>
					{queue.length} {queue.length === 1 ? "episode" : "episodes"}
				</span>
				<span className={css.rowActions}>
					<button type="button" className={css.panelToggle} onClick={props.onPlay}>
						Play now
					</button>
					<button
						type="button"
						className={css.panelToggle}
						onClick={() => updateLibrary((lib) => ({ ...lib, queue: [] }))}
					>
						Clear
					</button>
				</span>
			</div>
			{queue.map((episode, i) => (
				<div key={episode.url} className={css.row}>
					<span className={css.rowIndex}>{String(i + 1).padStart(2, "0")}</span>
					<button
						type="button"
						className={css.rowLink}
						onClick={() => props.onOpen(episode.url)}
					>
						{episode.title}
						<span className={css.historyDetail}> {episode.date}</span>
					</button>
					<span className={css.rowActions}>
						<button
							type="button"
							className={css.panelToggle}
							disabled={i === 0}
							aria-label={`Move ${episode.title} up`}
							onClick={() =>
								updateLibrary((lib) => moveInQueue(lib, episode.url, -1))
							}
						>
							Up
						</button>
						<button
							type="button"
							className={css.panelToggle}
							disabled={i === queue.length - 1}
							aria-label={`Move ${episode.title} down`}
							onClick={() =>
								updateLibrary((lib) => moveInQueue(lib, episode.url, 1))
							}
						>
							Down
						</button>
						<button
							type="button"
							className={css.panelToggle}
							aria-label={`Remove ${episode.title}`}
							onClick={() => updateLibrary((lib) => toggleQueued(lib, episode))}
						>
							Remove
						</button>
					</span>
				</div>
			))}
		</>
	)
}

function Moments(props: { onMoment: (moment: Moment) => void }) {
	const { library, updateLibrary } = useLibrary()

	if (library.moments.length === 0) {
		return (
			<p className={css.empty}>
				Heard something good? Press S, or the bookmark in the bar, and the show and
				time are kept here so you can find it later.
			</p>
		)
	}

	return (
		<>
			{library.moments.map((moment) => (
				<div key={moment.id} className={css.row}>
					<span className={css.rowTime}>
						{new Date(moment.at).toLocaleString([], {
							day: "2-digit",
							month: "short",
							hour: "2-digit",
							minute: "2-digit",
						})}
					</span>
					<span className={css.rowName}>
						{moment.title}
						<span className={css.historyDetail}>
							{" "}
							{moment.position === null
								? moment.from
								: `${moment.from}, ${moment.live ? "about " : ""}${clock(moment.position)} in`}
						</span>
					</span>
					<span className={css.rowActions}>
						{moment.url ? (
							<button
								type="button"
								className={css.panelToggle}
								aria-label={`Go to this moment in ${moment.title}`}
								onClick={() => props.onMoment(moment)}
							>
								Go to it
							</button>
						) : null}
						<button
							type="button"
							className={css.panelToggle}
							aria-label={`Remove the moment in ${moment.title}`}
							onClick={() =>
								updateLibrary((lib) => ({
									...lib,
									moments: lib.moments.filter((m) => m.id !== moment.id),
								}))
							}
						>
							Remove
						</button>
					</span>
				</div>
			))}
		</>
	)
}

/** The strip above the live channels: what was left unfinished, and what is new. */
export function CarryOn(props: {
	onResume: (url: string, from: number) => void
}) {
	const { library, updateLibrary } = useLibrary()
	const places = library.places.slice(0, 3)

	if (places.length === 0) {
		return null
	}

	return (
		<section className={css.block}>
			<h1 className={css.heading}>Carry on listening</h1>
			<div className={css.carryRow}>
				{places.map((place) => (
					<div key={place.url} className={css.carry}>
						<button
							type="button"
							className={css.carryMain}
							aria-label={`Carry on with ${place.title}`}
							onClick={() => props.onResume(place.url, place.position)}
						>
							<span
								className={css.carryArt}
								style={
									place.image
										? { backgroundImage: `url(${place.image})` }
										: undefined
								}
							/>
							<span className={css.carryText}>
								<span className={css.carryTitle}>{place.title}</span>
								<span className={css.tileSub}>
									{clock(place.duration - place.position)} left
								</span>
							</span>
						</button>
						<button
							type="button"
							className={classnames(css.iconButton, css.carryDrop)}
							aria-label={`Forget where I was in ${place.title}`}
							title="Remove"
							onClick={() => updateLibrary((lib) => forgetPlace(lib, place.url))}
						>
							×
						</button>
						<span
							className={css.carryProgress}
							style={{ width: `${(100 * place.position) / place.duration}%` }}
						/>
					</div>
				))}
			</div>
		</section>
	)
}

/** The newest from each followed show. */
export function NewEpisodes(props: { onOpen: (url: string) => void }) {
	const { library } = useLibrary()
	const tiles = useNewEpisodes(library.shows).slice(0, 6)

	if (tiles.length === 0) {
		return null
	}

	return (
		<section className={css.block}>
			<h1 className={css.heading}>New from shows you follow</h1>
			<div className={css.carryRow}>
				{tiles.map((tile) => (
					<div key={tile.url} className={css.carry}>
						<button
							type="button"
							className={css.carryMain}
							onClick={() => props.onOpen(tile.url)}
						>
							<span
								className={css.carryArt}
								style={
									tile.image ? { backgroundImage: `url(${tile.image})` } : undefined
								}
							/>
							<span className={css.carryText}>
								<span className={css.carryTitle}>{tile.title}</span>
								<span className={css.tileSub}>{tile.date}</span>
							</span>
						</button>
					</div>
				))}
			</div>
		</section>
	)
}
