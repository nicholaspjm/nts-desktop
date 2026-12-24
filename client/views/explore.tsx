import classnames from "classnames"
import { type Collection, type Paged, useCollection } from "../lib/episodes"
import type { ExploreFilters, Taxonomy } from "../lib/explore"
import css from "../shell.module.css"
import { EpisodeGrid, LoadMore, Tabs } from "../shell/tiles"

export type ExploreTab = "browse" | Collection

const TABS: { id: ExploreTab; label: string }[] = [
	{ id: "browse", label: "Browse" },
	{ id: "nts-picks", label: "NTS picks" },
	{ id: "recently-added", label: "Recently added" },
]

type ExploreProps = {
	taxonomy: Taxonomy
	filters: ExploreFilters
	onFilters: (filters: ExploreFilters) => void
	state: Paged
	tab: ExploreTab
	onTab: (tab: ExploreTab) => void
	onOpen: (url: string) => void
}

export function ExploreView(props: ExploreProps) {
	const { tab, onTab, onOpen } = props
	return (
		<>
			<h1 className={css.heading}>Explore</h1>
			<Tabs label="Explore" tabs={TABS} current={tab} onTab={onTab} />
			{tab === "browse" ? (
				<Browse {...props} />
			) : (
				<CollectionView key={tab} name={tab} onOpen={onOpen} />
			)}
		</>
	)
}

/** Episodes NTS has gathered itself. */
function CollectionView(props: { name: Collection; onOpen: (url: string) => void }) {
	const list = useCollection(props.name)
	return (
		<>
			{list.loading ? <p className={css.empty}>Loading…</p> : null}
			{list.error && list.tiles.length === 0 ? (
				<p className={css.empty}>Could not load shows.</p>
			) : null}
			<EpisodeGrid episodes={list.tiles} onOpen={props.onOpen} />
			<LoadMore list={list} />
		</>
	)
}

/**
 * Browsing the archive by mood and genre, the way the NTS site does.
 *
 * Filters narrow rather than widen: two genres means shows carrying both, and
 * two moods usually means nothing at all, which is why mood is single choice.
 * The result count is always on screen because of that. Without it, a
 * combination that legitimately matches four shows is indistinguishable from a
 * filter that has stopped working.
 *
 * A card opens the show through the same path the search results use, so
 * preview, playback and Open on NTS are the archive view's, not reimplemented.
 */
function Browse(props: ExploreProps) {
	const { taxonomy, filters, onFilters, state, onOpen } = props

	function toggleMood(id: string) {
		onFilters({ ...filters, mood: filters.mood === id ? null : id })
	}

	function toggleGenre(id: string) {
		const on = filters.genres.includes(id)
		onFilters({
			...filters,
			genres: on ? filters.genres.filter((g) => g !== id) : [...filters.genres, id],
		})
	}

	// Subgenres are only worth showing for a genre that is actually selected,
	// since all twenty expanded at once is 442 chips.
	const expanded = taxonomy.genres.filter((g) => filters.genres.includes(g.id))

	// A subgenre can be on without its genre, as after clicking a tag. It is shown
	// by itself: opening the whole genre for it would bury the results.
	const alone = taxonomy.genres
		.filter((g) => !filters.genres.includes(g.id))
		.flatMap((g) => g.subgenres)
		.filter((sub) => filters.genres.includes(sub.id))

	const chosen = filters.mood !== null || filters.genres.length > 0

	return (
		<>
			{taxonomy.error ? (
				<p className={css.empty}>Could not load the mood and genre lists.</p>
			) : null}

			<div className={css.filterGroup}>
				<div className={css.filterLabel}>Mood</div>
				<div className={css.filterChips}>
					{taxonomy.moods.map(function (mood) {
						return (
							<button
								key={mood.id}
								type="button"
								className={classnames(css.filterChip, {
									[css.filterChipOn]: filters.mood === mood.id,
								})}
								aria-pressed={filters.mood === mood.id}
								onClick={() => toggleMood(mood.id)}
								title={mood.description || mood.name}
							>
								{mood.name}
							</button>
						)
					})}
				</div>
			</div>

			<div className={css.filterGroup}>
				<div className={css.filterLabel}>Genre</div>
				<div className={css.filterChips}>
					{taxonomy.genres.map(function (genre) {
						return (
							<button
								key={genre.id}
								type="button"
								className={classnames(css.filterChip, {
									[css.filterChipOn]: filters.genres.includes(genre.id),
								})}
								aria-pressed={filters.genres.includes(genre.id)}
								onClick={() => toggleGenre(genre.id)}
							>
								{genre.name}
							</button>
						)
					})}
				</div>
			</div>

			{alone.length > 0 ? (
				<div className={css.filterGroup}>
					<div className={css.filterLabel}>Chosen</div>
					<div className={css.filterChips}>
						{alone.map((sub) => (
							<button
								key={sub.id}
								type="button"
								className={classnames(css.filterChip, css.filterChipOn)}
								aria-pressed={true}
								title="Remove"
								onClick={() => toggleGenre(sub.id)}
							>
								{sub.name}
							</button>
						))}
					</div>
				</div>
			) : null}

			{expanded.map(function (genre) {
				return (
					<div className={css.filterGroup} key={genre.id}>
						<div className={css.filterLabel}>{genre.name}</div>
						<div className={css.filterChips}>
							{genre.subgenres.map(function (sub) {
								return (
									<button
										key={sub.id}
										type="button"
										className={classnames(css.filterChip, css.filterChipSub, {
											[css.filterChipOn]: filters.genres.includes(sub.id),
										})}
										aria-pressed={filters.genres.includes(sub.id)}
										onClick={() => toggleGenre(sub.id)}
									>
										{sub.name}
									</button>
								)
							})}
						</div>
					</div>
				)
			})}

			<div className={css.filterFoot}>
				<span className={css.filterCount}>
					{state.loading
						? "Loading..."
						: state.error
							? "Could not load shows."
							: `${state.total.toLocaleString()} ${state.total === 1 ? "show" : "shows"}`}
				</span>
				{chosen ? (
					<button
						type="button"
						className={css.filterClear}
						onClick={() => onFilters({ mood: null, genres: [] })}
					>
						Clear
					</button>
				) : null}
			</div>

			{!state.loading && !state.error && state.tiles.length === 0 ? (
				<p className={css.empty}>
					Nothing carries all of those at once. Filters narrow rather than widen, so
					try removing one.
				</p>
			) : null}

			<EpisodeGrid episodes={state.tiles} onOpen={onOpen} />
			<LoadMore list={state} />
		</>
	)
}
