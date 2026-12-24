import css from "../shell.module.css"

export const USAGE_DOC =
	"https://github.com/nicholaspjm/nts-desktop/blob/main/docs/usage-data.md"

type Props = {
	onAnswer: (yes: boolean) => void
	onExternal: (url: string) => void
}

/** Asked once. Both answers are one click, and neither is dressed up as the right one. */
export function UsageNote(props: Props) {
	return (
		<section className={css.note} aria-label="Usage data">
			<p>
				This app counts how many people use it and reports crashes, without knowing
				who anyone is. Would you also share which features you use, and when? It
				never sends what you play or search for, and you can change both in Settings.
			</p>
			<div className={css.cardActions}>
				<button
					type="button"
					className={css.button}
					onClick={() => props.onAnswer(true)}
				>
					Share it
				</button>
				<button
					type="button"
					className={css.button}
					onClick={() => props.onAnswer(false)}
				>
					No thanks
				</button>
				<button
					type="button"
					className={css.linkButton}
					onClick={() => props.onExternal(USAGE_DOC)}
				>
					See everything it sends
				</button>
			</div>
		</section>
	)
}
