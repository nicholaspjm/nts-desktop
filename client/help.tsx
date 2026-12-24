import { useEffect, useRef } from "react"

import css from "./help.module.css"
import { MOMENT_KEYS } from "./views/settings"

type Props = {
	hide: boolean
	onHide: () => void
}

const KEYS: [string[], string][] = [
	[["Space"], "Play or stop"],
	[["1", "2"], "Play or stop a live channel"],
	[["+", "-"], "Volume up or down (the up and down arrows work too)"],
	[["M"], "Mute"],
	[["S"], "Save this moment: the show and the time, kept in Library"],
	[["F"], "Full screen"],
	[["N"], "Mini player"],
	[["Esc"], "Go back"],
	[["?"], "Show or hide this"],
]

const TIPS = [
	"The moon by the volume is a sleep timer. It fades out before it stops.",
	"Click the artwork in the bar for full screen, stream details and the tracklist.",
	"Click any show in the schedule to open it. Repeats marked (R) can be played now.",
	"Paste an nts.live show link into Search to open it.",
	"Follow a show from its All episodes page to be told when it comes on air.",
	"The heart on an episode saves it. The list beside it lines it up to play next.",
	`${MOMENT_KEYS} saves the moment while you are in another app.`,
	"Tuned in late? From the start plays a repeat from the top.",
	"The loop in the bar keeps going: when a recording ends, a similar one plays.",
	"The next and previous keys on a keyboard skip 30 seconds in a recording.",
	"Closing the window keeps the radio playing. Open the app again to bring it back.",
]

export function Help(props: Props) {
	const { hide, onHide } = props
	const close = useRef<HTMLButtonElement | null>(null)

	// Focus moves in on opening and back out on closing, so the keyboard is never
	// left acting on something behind this.
	useEffect(
		function () {
			if (hide) {
				return
			}
			const before = document.activeElement as HTMLElement | null
			close.current?.focus()
			return () => before?.focus?.()
		},
		[hide],
	)

	if (hide) {
		return null
	}

	return (
		<div
			className={css.backdrop}
			onMouseDown={(evt) => {
				if (evt.target === evt.currentTarget) {
					onHide()
				}
			}}
		>
			<div className={css.help} role="dialog" aria-modal="true" aria-label="Help">
				<div className={css.head}>
					<h1>Help</h1>
					<button type="button" ref={close} onClick={onHide}>
						Close
					</button>
				</div>

				<h2>Keyboard</h2>
				<dl>
					{KEYS.map(([keys, what]) => (
						<div key={what}>
							<dt>
								{keys.map((k) => (
									<kbd key={k}>{k}</kbd>
								))}
							</dt>
							<dd>{what}</dd>
						</div>
					))}
				</dl>

				<h2>Good to know</h2>
				<ul>
					{TIPS.map((tip) => (
						<li key={tip}>{tip}</li>
					))}
				</ul>
			</div>
		</div>
	)
}
