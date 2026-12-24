import classnames from "classnames"
import type { ChannelInfo, Info } from "../lib/live"
import type { StreamSource as Source } from "../lib/playback"
import css from "../shell.module.css"
import { type OnTag, Tags, sameSource, time } from "../shell/shared"

type ChannelCardProps = {
	channel: 1 | 2
	// Undefined until the first answer, null when NTS has nothing for this one.
	info: ChannelInfo | null | undefined
	active: boolean
	onPlay: () => void
	onFromStart: (url: string) => void
	onStop: () => void
	onOpenNTS: () => void
	onShow: (alias: string) => void
	onTag: OnTag
}

export function ChannelCard(props: ChannelCardProps) {
	const { channel, info, active, onPlay, onStop, onOpenNTS, onShow, onTag } = props
	const { onFromStart } = props
	const now = info?.now

	return (
		<article className={css.card}>
			<div
				className={css.cardArt}
				style={now?.image ? { backgroundImage: `url(${now.image})` } : undefined}
			>
				<span className={css.cardBadge}>{channel}</span>
			</div>
			<div className={css.cardBody}>
				<h2 className={css.cardTitle}>
					{now?.name ?? (info === null ? `NTS ${channel}` : "Loading")}
				</h2>
				<div className={css.cardMeta}>
					{now ? (
						<>
							<span>
								{time(now.starts)} - {time(now.ends)}
							</span>
							{now.location ? <span>{now.location}</span> : null}
						</>
					) : null}
				</div>
				{now?.description ? <p className={css.cardDesc}>{now.description}</p> : null}
				{now ? (
					<Tags
						genres={now.genres}
						moods={now.moods}
						maxGenres={4}
						maxMoods={2}
						onTag={onTag}
					/>
				) : null}
				<div className={css.cardActions}>
					<button
						type="button"
						className={classnames(css.button, { [css.buttonActive]: active })}
						onClick={active ? onStop : onPlay}
					>
						{active ? "Stop" : "Play"}
					</button>
					{now?.recorded && now.url ? (
						<button
							type="button"
							className={css.button}
							title="Play the recording of this show from the top"
							onClick={() => onFromStart(now.url)}
						>
							From the start
						</button>
					) : null}
					{now?.showAlias ? (
						<>
							<button
								type="button"
								className={css.button}
								onClick={() => onShow(now.showAlias)}
							>
								All episodes
							</button>
							<button type="button" className={css.button} onClick={onOpenNTS}>
								Open on NTS
							</button>
						</>
					) : null}
				</div>
				{info?.next ? (
					<div className={css.cardMeta}>
						Next: {info.next.name} at {time(info.next.starts)}
					</div>
				) : null}
			</div>
		</article>
	)
}

type LiveProps = {
	live: Info | null
	source: Source | null
	onPlay: (source: Source) => void
	onFromStart: (url: string) => void
	onStop: () => void
	onOpenNTS: (channel: 1 | 2) => void
	onShow: (alias: string) => void
	onTag: OnTag
}

export function LiveView(props: LiveProps) {
	const { live, source, onPlay, onStop, onOpenNTS, onShow, onTag } = props
	const { onFromStart } = props

	return (
		<>
			<h1 className={css.heading}>Live now</h1>
			<div className={css.channels}>
				{([1, 2] as const).map(function (id) {
					const info = id === 1 ? live?.channel1 : live?.channel2
					return (
						<ChannelCard
							key={id}
							channel={id}
							info={info}
							active={sameSource(source, { kind: "channel", id })}
							onPlay={() => onPlay({ kind: "channel", id })}
							onFromStart={onFromStart}
							onStop={onStop}
							onOpenNTS={() => onOpenNTS(id)}
							onShow={onShow}
							onTag={onTag}
						/>
					)
				})}
			</div>
		</>
	)
}
