import { useEffect } from "react"

import { rememberSearch } from "~/lib/library"
import { useLibrary } from "../lib/library"
import {
	type SearchState,
	type SortOrder,
	isShowURL,
	sortResults,
} from "../lib/search"
import { track, used } from "../lib/usage"
import css from "../shell.module.css"
import { EpisodeGrid, LoadMore } from "../shell/tiles"

type SearchProps = {
	query: string
	onQuery: (query: string) => void
	state: SearchState
	order: SortOrder
	onOrder: (order: SortOrder) => void
	onOpen: (url: string) => void
}

export function SearchView(props: SearchProps) {
	const { query, onQuery, state, order, onOrder, onOpen } = props
	const pasted = isShowURL(query)
	const results = sortResults(state.tiles, order)
	const { library, updateLibrary } = useLibrary()

	// A search counts as one worth offering again once something came of it.
	const remember = () => updateLibrary((lib) => rememberSearch(lib, query))

	const { asked, loading, error, total } = state
	const settled = asked && !loading && !error && !pasted
	// biome-ignore lint/correctness/useExhaustiveDependencies: once per search, however many pages it runs to
	useEffect(
		function () {
			if (settled) {
				used("search")
				track({ kind: "search", name: total > 0 ? "results" : "empty" })
			}
		},
		[settled],
	)

	return (
		<>
			<h1 className={css.heading}>Search the archive</h1>
			<div className={css.searchRow}>
				<input
					className={css.searchInput}
					value={query}
					placeholder="Show, artist, or paste an nts.live show link"
					aria-label="Search"
					onChange={(e) => onQuery(e.target.value)}
					onKeyDown={(e) => {
						if (e.key !== "Enter") {
							return
						}
						if (pasted) {
							onOpen(query.trim())
						} else {
							remember()
						}
					}}
				/>
				{pasted ? (
					<button
						type="button"
						className={css.button}
						onClick={() => onOpen(query.trim())}
					>
						Open
					</button>
				) : null}
				{state.tiles.length > 0 ? (
					<select
						className={css.barSelect}
						value={order}
						aria-label="Sort results"
						onChange={(e) => onOrder(e.target.value as SortOrder)}
					>
						<option value="relevance">Relevance</option>
						<option value="newest">Newest</option>
						<option value="oldest">Oldest</option>
					</select>
				) : null}
			</div>

			{pasted ? (
				<p className={css.empty}>That is a show link. Press Open to load it.</p>
			) : null}
			{query === "" && library.searches.length > 0 ? (
				<div className={css.filterGroup}>
					<div className={css.filterLabel}>Recent</div>
					<div className={css.filterChips}>
						{library.searches.map((text) => (
							<button
								key={text}
								type="button"
								className={css.filterChip}
								onClick={() => onQuery(text)}
							>
								{text}
							</button>
						))}
						<button
							type="button"
							className={css.filterClear}
							onClick={() => updateLibrary((lib) => ({ ...lib, searches: [] }))}
						>
							Clear
						</button>
					</div>
				</div>
			) : null}
			{state.loading ? <p className={css.empty}>Searching…</p> : null}
			{state.error ? <p className={css.empty}>Search failed.</p> : null}
			{!state.loading &&
			!state.error &&
			state.asked &&
			!pasted &&
			state.tiles.length === 0 ? (
				<p className={css.empty}>Nothing found.</p>
			) : null}

			<EpisodeGrid
				episodes={results}
				onOpen={function (url) {
					remember()
					onOpen(url)
				}}
			/>
			<LoadMore list={state} />
		</>
	)
}
