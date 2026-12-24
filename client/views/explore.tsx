import classnames from "classnames"
import type { ExploreFilters, ExploreState, Taxonomy } from "../lib/explore"
import css from "../shell.module.css"
import { Tags } from "../shell/shared"

type ExploreProps = {
	taxonomy: Taxonomy
	filters: ExploreFilters
	onFilters: (filters: ExploreFilters) => void
	state: ExploreState
	onOpen: (url: string) => void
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
export function ExploreView(props: ExploreProps) {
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

	const chosen = filters.mood !== null || filters.genres.length > 0

	return (
		<>
			<h1 className={css.heading}>Explore</h1>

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

			{!state.loading && !state.error && state.shows.length === 0 ? (
				<p className={css.empty}>
					Nothing carries all of those at once. Filters narrow rather than widen, so
					try removing one.
				</p>
			) : null}

			<div className={css.grid}>
				{state.shows.map(function (show) {
					return (
						<button
							key={show.url}
							type="button"
							className={css.tile}
							onClick={() => onOpen(show.url)}
						>
							<div
								className={css.tileArt}
								style={
									show.image ? { backgroundImage: `url(${show.image})` } : undefined
								}
							/>
							<div className={css.tileBody}>
								<h2 className={css.tileTitle}>{show.title}</h2>
								<p className={css.tileSub}>
									{[show.date, show.location].filter(Boolean).join(" · ")}
								</p>
								<Tags
									genres={show.genres}
									moods={show.moods}
									maxGenres={3}
									maxMoods={1}
								/>
							</div>
						</button>
					)
				})}
			</div>

			{state.hasMore ? (
				<div className={css.loadMoreRow}>
					<button
						type="button"
						className={css.button}
						onClick={state.loadMore}
						disabled={state.loadingMore}
					>
						{state.loadingMore ? "Loading..." : "Load more"}
					</button>
				</div>
			) : null}
		</>
	)
}
