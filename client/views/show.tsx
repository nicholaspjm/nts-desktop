import classnames from "classnames"

import { isFollowed, toggleFollow } from "~/lib/library"
import { artwork } from "~/lib/media"
import { useShowPage } from "../lib/episodes"
import { useLibrary } from "../lib/library"
import { used } from "../lib/usage"
import css from "../shell.module.css"
import { EpisodeGrid, LoadMore } from "../shell/tiles"

type Props = {
	alias: string
	backLabel: string
	onBack: () => void
	onOpen: (url: string) => void
	onExternal: (url: string) => void
}

/** Everything NTS has by one artist or show, newest first. */
export function ShowPageView(props: Props) {
	const { alias, backLabel, onBack, onOpen, onExternal } = props
	const { show, error, episodes } = useShowPage(alias)
	const { library, updateLibrary } = useLibrary()
	const following = isFollowed(library, alias)

	return (
		<>
			<button type="button" className={css.backLink} onClick={onBack}>
				← {backLabel}
			</button>

			{error ? (
				<p className={css.empty}>This show could not be loaded.</p>
			) : !show ? (
				<p className={css.empty}>Loading show…</p>
			) : (
				<article className={classnames(css.detail, css.showHead)}>
					<div
						className={css.detailArt}
						style={
							show.image ? { backgroundImage: `url(${show.image})` } : undefined
						}
					/>
					<div className={css.detailBody}>
						<h1 className={css.detailTitle}>{show.name}</h1>
						<div className={css.cardMeta}>
							{show.location ? <span>{show.location}</span> : null}
							{show.frequency ? <span>{show.frequency}</span> : null}
							{episodes.total > 0 ? (
								<span>
									{episodes.total} {episodes.total === 1 ? "episode" : "episodes"}
								</span>
							) : null}
						</div>
						{show.description ? (
							<p className={css.detailDesc}>{show.description}</p>
						) : null}
						<div className={css.cardActions}>
							<button
								type="button"
								className={classnames(css.button, {
									[css.buttonActive]: following,
								})}
								aria-pressed={following}
								title={
									following
										? "Stop following"
										: "Get told when this show is live, and see new episodes on the front page"
								}
								onClick={function () {
									updateLibrary((lib) =>
										toggleFollow(lib, {
											alias,
											name: show.name,
											image: artwork(show.image, 400),
										}),
									)
									if (!following) {
										used("follow")
									}
								}}
							>
								{following ? "Following" : "Follow"}
							</button>
							<button
								type="button"
								className={css.button}
								onClick={() => onExternal(`https://www.nts.live/shows/${alias}`)}
							>
								Open on NTS
							</button>
						</div>
					</div>
				</article>
			)}

			<h2 className={css.heading}>Episodes</h2>
			{episodes.loading ? <p className={css.empty}>Loading episodes…</p> : null}
			{episodes.error && episodes.tiles.length === 0 ? (
				<p className={css.empty}>The episodes could not be loaded.</p>
			) : null}
			<EpisodeGrid episodes={episodes.tiles} onOpen={onOpen} />
			<LoadMore list={episodes} />
		</>
	)
}
