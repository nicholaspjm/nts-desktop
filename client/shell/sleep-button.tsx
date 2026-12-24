import classnames from "classnames"
import { useEffect, useRef, useState } from "react"
import type { SleepTimer } from "../lib/controls"
import { used } from "../lib/usage"
import css from "../shell.module.css"

const SLEEP_CHOICES = [15, 30, 60, 90]

/**
 * The sleep timer, wherever something is playing.
 *
 * It lived in the full screen view's stream panel, so it could not be found
 * without knowing it was there, and a recording had no way to reach it at all.
 */
export function SleepButton(props: { sleep: SleepTimer; playing: boolean }) {
	const { sleep, playing } = props
	const [open, setOpen] = useState(false)
	const wrap = useRef<HTMLDivElement | null>(null)

	useEffect(
		function () {
			if (!open) {
				return
			}

			function dismiss(evt: MouseEvent) {
				if (!wrap.current?.contains(evt.target as Node)) {
					setOpen(false)
				}
			}

			// Caught on the way down, so Escape closes this and not the view under it.
			function onKey(evt: KeyboardEvent) {
				if (evt.key === "Escape") {
					evt.stopPropagation()
					setOpen(false)
				}
			}

			document.addEventListener("mousedown", dismiss)
			window.addEventListener("keydown", onKey, true)
			return function () {
				document.removeEventListener("mousedown", dismiss)
				window.removeEventListener("keydown", onKey, true)
			}
		},
		[open],
	)

	const { remaining } = sleep
	const left = remaining === null ? "" : `${Math.max(1, Math.ceil(remaining / 60))}m`

	return (
		<div className={css.sleepWrap} ref={wrap}>
			<button
				type="button"
				className={classnames(css.iconButton, { [css.sleepOn]: remaining !== null })}
				disabled={!playing}
				aria-haspopup="menu"
				aria-expanded={open}
				aria-label={left ? `Sleep timer, ${left} left` : "Sleep timer"}
				title={
					!playing
						? "Sleep timer (play something first)"
						: left
							? `Stops in ${left}`
							: "Sleep timer"
				}
				onClick={() => setOpen((x) => !x)}
			>
				<svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true">
					<path
						d="M13.2 10.1A5.8 5.8 0 0 1 5.9 2.8a5.8 5.8 0 1 0 7.3 7.3z"
						fill="currentColor"
					/>
				</svg>
				{left ? <span className={css.sleepLeft}>{left}</span> : null}
			</button>
			{open && playing ? (
				<div className={css.sleepMenu} role="menu">
					<div className={css.menuHeading}>Stop playing in</div>
					{SLEEP_CHOICES.map((m) => (
						<button
							key={m}
							type="button"
							role="menuitem"
							className={css.menuItem}
							onClick={() => {
								used("sleep-timer")
								sleep.set(m)
								setOpen(false)
							}}
						>
							{m} minutes
						</button>
					))}
					{remaining !== null ? (
						<button
							type="button"
							role="menuitem"
							className={css.menuItem}
							onClick={() => {
								sleep.cancel()
								setOpen(false)
							}}
						>
							Turn off
						</button>
					) : null}
				</div>
			) : null}
		</div>
	)
}
