import {
	type SearchState,
	type SortOrder,
	isShowURL,
	sortResults,
} from "../lib/search"
import css from "../shell.module.css"
import { Tags } from "../shell/shared"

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
	const results = sortResults(state.results, order)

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
						if (e.key === "Enter" && pasted) {
							onOpen(query.trim())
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
				{state.results.length > 0 ? (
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
			{state.loading ? <p className={css.empty}>Searching…</p> : null}
			{state.error ? <p className={css.empty}>Search failed.</p> : null}
			{!state.loading &&
			!state.error &&
			query.trim().length >= 2 &&
			!pasted &&
			state.results.length === 0 ? (
				<p className={css.empty}>Nothing found.</p>
			) : null}

			<div className={css.grid}>
				{results.map(function (result) {
					return (
						<button
							key={result.url}
							type="button"
							className={css.tile}
							onClick={() => onOpen(result.url)}
						>
							<div
								className={css.tileArt}
								style={
									result.image
										? { backgroundImage: `url(${result.image})` }
										: undefined
								}
							/>
							<div className={css.tileBody}>
								<h2 className={css.tileTitle}>{result.title}</h2>
								<p className={css.tileSub}>
									{[result.date, result.location].filter(Boolean).join(" · ")}
								</p>
								<Tags
									genres={result.genres}
									moods={result.moods}
									maxGenres={3}
									maxMoods={1}
								/>
							</div>
						</button>
					)
				})}
			</div>
		</>
	)
}
