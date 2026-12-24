import classnames from "classnames"

import {
	type Episode,
	isQueued,
	isSaved,
	toggleQueued,
	toggleSaved,
} from "~/lib/library"
import type { Tag } from "~/lib/tags"
import type { Paged } from "../lib/episodes"
import { useLibrary } from "../lib/library"
import { track, used } from "../lib/usage"
import css from "../shell.module.css"
import { Heart, Queue } from "./icons"
import { Tags } from "./shared"

/** Saving an episode and queueing it, with whatever words the place has room for. */
export function useEpisodeActions(episode: Episode) {
	const { library, updateLibrary } = useLibrary()
	const saved = isSaved(library, episode.url)
	const queued = isQueued(library, episode.url)
	return {
		saved,
		queued,
		save() {
			updateLibrary((lib) => toggleSaved(lib, episode))
			if (!saved) {
				used("favourite")
				track({ kind: "milestone", name: "first-favourite" })
			}
		},
		queue() {
			updateLibrary((lib) => toggleQueued(lib, episode))
			if (!queued) {
				used("queue-add")
			}
		},
	}
}

type TileProps = {
	episode: Episode & { genres?: Tag[]; moods?: Tag[] }
	onOpen: (url: string) => void
}

export function EpisodeTile(props: TileProps) {
	const { episode, onOpen } = props
	const { saved, queued, save, queue } = useEpisodeActions(episode)

	return (
		<div className={css.tileWrap}>
			<button type="button" className={css.tile} onClick={() => onOpen(episode.url)}>
				<div
					className={css.tileArt}
					style={
						episode.image ? { backgroundImage: `url(${episode.image})` } : undefined
					}
				/>
				<div className={css.tileBody}>
					<h2 className={css.tileTitle}>{episode.title}</h2>
					<p className={css.tileSub}>
						{[episode.date, episode.location].filter(Boolean).join(" · ")}
					</p>
					<Tags
						genres={episode.genres}
						moods={episode.moods}
						maxGenres={3}
						maxMoods={1}
					/>
				</div>
			</button>
			<div className={css.tileActions}>
				<button
					type="button"
					className={classnames(css.tileAction, { [css.tileActionOn]: saved })}
					aria-pressed={saved}
					aria-label={`Save ${episode.title}`}
					title={saved ? "Remove from favourites" : "Add to favourites"}
					onClick={save}
				>
					<Heart on={saved} />
				</button>
				<button
					type="button"
					className={classnames(css.tileAction, { [css.tileActionOn]: queued })}
					aria-pressed={queued}
					aria-label={`Queue ${episode.title}`}
					title={queued ? "Remove from up next" : "Add to up next"}
					onClick={queue}
				>
					<Queue on={queued} />
				</button>
			</div>
		</div>
	)
}

export function EpisodeGrid(props: {
	episodes: TileProps["episode"][]
	onOpen: (url: string) => void
}) {
	return (
		<div className={css.grid}>
			{props.episodes.map((episode) => (
				<EpisodeTile key={episode.url} episode={episode} onOpen={props.onOpen} />
			))}
		</div>
	)
}

/** The button under a list that has more to give. */
export function LoadMore(props: { list: Paged }) {
	const { list } = props
	if (!list.hasMore) {
		return null
	}
	return (
		<div className={css.loadMoreRow}>
			<button
				type="button"
				className={css.button}
				onClick={list.loadMore}
				disabled={list.loadingMore}
			>
				{list.loadingMore ? "Loading..." : list.error ? "Try again" : "Load more"}
			</button>
		</div>
	)
}

export function Tabs<T extends string>(props: {
	label: string
	tabs: { id: T; label: string }[]
	current: T
	onTab: (id: T) => void
}) {
	return (
		<div className={css.tabs} role="tablist" aria-label={props.label}>
			{props.tabs.map((tab) => (
				<button
					key={tab.id}
					type="button"
					role="tab"
					aria-selected={tab.id === props.current}
					className={classnames(css.tab, {
						[css.tabOn]: tab.id === props.current,
					})}
					onClick={() => props.onTab(tab.id)}
				>
					{tab.label}
				</button>
			))}
		</div>
	)
}
