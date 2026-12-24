import classnames from "classnames"
import type { Mixtape } from "../lib/mixtapes"
import type { StreamSource as Source } from "../lib/playback"
import { PlayButton } from "../play"
import css from "../shell.module.css"
import { sameSource } from "../shell/shared"

type MixtapesProps = {
	mixtapes: Mixtape[]
	loading: boolean
	source: Source | null
	onSelect: (alias: string) => void
	onPlay: (alias: string) => void
	onStop: () => void
}

export function MixtapesView(props: MixtapesProps) {
	const { mixtapes, loading, source, onSelect, onPlay, onStop } = props

	return (
		<>
			<h1 className={css.heading}>Infinite Mixtapes</h1>
			{loading && mixtapes.length === 0 ? (
				<p className={css.empty}>Loading mixtapes…</p>
			) : null}
			{!loading && mixtapes.length === 0 ? (
				<p className={css.empty}>Could not load mixtapes. Trying again shortly.</p>
			) : null}
			<div className={css.grid}>
				{mixtapes.map(function (mixtape) {
					const active = sameSource(source, {
						kind: "mixtape",
						alias: mixtape.alias,
					})
					return (
						// The play button sits over the tile rather than in it, since one
						// button cannot contain another.
						<div key={mixtape.alias} className={css.tileWrap}>
							<button
								type="button"
								className={classnames(css.tile, { [css.tileActive]: active })}
								onClick={() => onSelect(mixtape.alias)}
							>
								<div
									className={css.tileArt}
									style={
										mixtape.image
											? { backgroundImage: `url(${mixtape.image})` }
											: undefined
									}
								/>
								<div className={css.tileBody}>
									<h2 className={css.tileTitle}>
										{active ? "▍ " : ""}
										{mixtape.title}
									</h2>
									<p className={css.tileSub}>{mixtape.subtitle}</p>
								</div>
							</button>
							<div className={css.tilePlayArea}>
								<button
									type="button"
									className={classnames(css.tilePlay, { [css.tilePlayOn]: active })}
									aria-label={`${active ? "Stop" : "Play"} ${mixtape.title}`}
									title={active ? "Stop" : "Play"}
									onClick={() => (active ? onStop() : onPlay(mixtape.alias))}
								>
									<PlayButton playing={active} className={css.tilePlayGlyph} />
								</button>
							</div>
						</div>
					)
				})}
			</div>
		</>
	)
}

type MixtapeDetailProps = {
	mixtape: Mixtape
	playing: boolean
	onPlay: () => void
	onStop: () => void
	onBack: () => void
}

export function MixtapeDetail(props: MixtapeDetailProps) {
	const { mixtape, playing, onPlay, onStop, onBack } = props

	return (
		<>
			<button type="button" className={css.backLink} onClick={onBack}>
				← All mixtapes
			</button>

			<article className={css.detail}>
				<div
					className={css.detailArt}
					style={
						mixtape.image ? { backgroundImage: `url(${mixtape.image})` } : undefined
					}
				/>
				<div className={css.detailBody}>
					<h1 className={css.detailTitle}>{mixtape.title}</h1>
					<p className={css.detailSub}>{mixtape.subtitle}</p>
					{mixtape.description ? (
						<p className={css.detailDesc}>{mixtape.description}</p>
					) : null}
					<div className={css.cardActions}>
						<button
							type="button"
							className={classnames(css.button, { [css.buttonActive]: playing })}
							onClick={playing ? onStop : onPlay}
						>
							{playing ? "Stop" : "Play"}
						</button>
					</div>
				</div>
			</article>
		</>
	)
}
