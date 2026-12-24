import type { HistoryEntry } from "../lib/controls"
import css from "../shell.module.css"

type HistoryProps = {
	entries: HistoryEntry[]
	onOpen: (url: string) => void
	onClear: () => void
}

export function HistoryView(props: HistoryProps) {
	const { entries, onOpen, onClear } = props

	if (entries.length === 0) {
		return <p className={css.empty}>Nothing played yet.</p>
	}

	return (
		<>
			<div className={css.panelHead}>
				<span className={css.heading}>Listening history</span>
				<button type="button" className={css.panelToggle} onClick={onClear}>
					Clear
				</button>
			</div>

			{entries.map(function (entry, i) {
				const when = entry.at ? new Date(entry.at) : null
				return (
					<div key={`${entry.at}-${entry.name}-${i}`} className={css.row}>
						<span className={css.rowTime}>
							{when && !Number.isNaN(when.getTime())
								? when.toLocaleString([], {
										day: "2-digit",
										month: "short",
										hour: "2-digit",
										minute: "2-digit",
									})
								: ""}
						</span>
						<span className={css.rowName}>
							{entry.name}
							{entry.detail ? (
								<span className={css.historyDetail}> {entry.detail}</span>
							) : null}
						</span>
						{entry.kind === "archive" && entry.url ? (
							<button
								type="button"
								className={css.panelToggle}
								onClick={() => onOpen(entry.url as string)}
							>
								Open
							</button>
						) : null}
					</div>
				)
			})}
		</>
	)
}
