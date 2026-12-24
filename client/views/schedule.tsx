import classnames from "classnames"
import { Fragment } from "react"
import type { Info, ShowInfo } from "../lib/live"
import css from "../shell.module.css"
import { time } from "../shell/shared"

type ScheduleProps = {
	live: Info | null
	onOpen: (url: string) => void
}

/** "Tomorrow", or the weekday, for a show that is not on today. */
function dayName(date: Date): string {
	const tomorrow = new Date()
	tomorrow.setDate(tomorrow.getDate() + 1)
	return date.toDateString() === tomorrow.toDateString()
		? "Tomorrow"
		: date.toLocaleDateString([], { weekday: "long" })
}

function ScheduleColumn(props: {
	title: string
	shows: ShowInfo[] | undefined
	onOpen: (url: string) => void
}) {
	const { title, shows = [], onOpen } = props
	return (
		<section>
			<h1 className={css.heading}>{title}</h1>
			{shows.length === 0 ? (
				<p className={css.empty}>No schedule from NTS for this channel right now.</p>
			) : null}
			{shows.map(function (show, i) {
				const key = `${show.showAlias}-${show.starts.toISOString()}`
				const before = shows[i - 1]
				const newDay =
					before && before.starts.toDateString() !== show.starts.toDateString()
				const row = (
					<>
						<span className={css.rowTime}>
							{i === 0 ? "On now" : time(show.starts)}
						</span>
						<span className={css.rowName}>{show.name}</span>
					</>
				)
				return (
					<Fragment key={key}>
						{newDay ? <h2 className={css.rowDay}>{dayName(show.starts)}</h2> : null}
						{show.url ? (
							<button
								type="button"
								className={classnames(css.row, css.rowButton, {
									[css.rowNow]: i === 0,
								})}
								title="Open this show"
								onClick={() => onOpen(show.url)}
							>
								{row}
								<span className={css.rowArrow} aria-hidden="true">
									→
								</span>
							</button>
						) : (
							<div className={classnames(css.row, { [css.rowNow]: i === 0 })}>
								{row}
							</div>
						)}
					</Fragment>
				)
			})}
		</section>
	)
}

export function ScheduleView(props: ScheduleProps) {
	const { live, onOpen } = props

	if (!live) {
		return <p className={css.empty}>Loading schedule…</p>
	}

	return (
		<div className={css.scheduleCols}>
			<ScheduleColumn
				title="Channel 1"
				shows={live.channel1?.schedule}
				onOpen={onOpen}
			/>
			<ScheduleColumn
				title="Channel 2"
				shows={live.channel2?.schedule}
				onOpen={onOpen}
			/>
		</div>
	)
}
