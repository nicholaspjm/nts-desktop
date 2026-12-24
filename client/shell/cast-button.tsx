import classnames from "classnames"
import { useEffect, useRef, useState } from "react"
import type { CastDevice, CastStatus } from "../lib/cast"
import css from "../shell.module.css"

type CastButtonProps = {
	devices: CastDevice[]
	target: string | null
	// A device is holding the stream, as opposed to merely being selected.
	casting: boolean
	// Whether there is anything a device could actually be given. Archive shows
	// play through embedded players rather than the stream, so they cannot go to
	// a Cast device at all.
	canCast: boolean
	status: CastStatus
	error?: string
	onOpen: () => void
	onClose: () => void
	onSelect: (deviceId: string) => void
	onStop: () => void
	onRescan: () => void
}

const CAST_NOTE: Record<CastStatus, string> = {
	idle: "",
	connecting: "Connecting to the device",
	buffering: "Connecting to the device",
	playing: "Playing on the device",
	reconnecting: "Lost the device, trying again",
	failed: "The device would not play this",
}

/**
 * Casting, as its own control rather than an entry in the output picker.
 *
 * Handing a device the stream is not the same kind of act as choosing a sound
 * card: the audio stops coming from this machine entirely and the device
 * fetches it directly, which is why it gets a button people can find rather
 * than a line buried in a dropdown.
 */
export function CastButton(props: CastButtonProps) {
	const {
		devices,
		target,
		casting,
		canCast,
		status,
		error,
		onOpen,
		onClose,
		onSelect,
		onStop,
		onRescan,
	} = props
	const [open, setOpen] = useState(false)
	const wrap = useRef<HTMLDivElement | null>(null)

	useEffect(
		function () {
			if (!open) {
				return
			}

			function dismiss(evt: MouseEvent) {
				if (wrap.current && !wrap.current.contains(evt.target as Node)) {
					setOpen(false)
				}
			}

			function onKey(evt: KeyboardEvent) {
				if (evt.key === "Escape") {
					setOpen(false)
				}
			}

			document.addEventListener("mousedown", dismiss)
			document.addEventListener("keydown", onKey)
			return function () {
				document.removeEventListener("mousedown", dismiss)
				document.removeEventListener("keydown", onKey)
			}
		},
		[open],
	)

	function toggle() {
		// Only on the way open. Browsing the network is what makes Windows ask
		// about the firewall, so it waits for someone to actually want it.
		if (open) {
			onClose()
		} else {
			onOpen()
		}
		setOpen((x) => !x)
	}

	const armed = target !== null
	const active = devices.find((d) => d.id === target)
	const note = casting || status === "failed" ? CAST_NOTE[status] : ""

	return (
		<div className={css.castWrap} ref={wrap}>
			<button
				type="button"
				className={classnames(css.iconButton, { [css.castOn]: casting })}
				onClick={toggle}
				aria-haspopup="menu"
				aria-expanded={open}
				aria-label={casting ? "Casting, change device" : "Cast to a device"}
				title={
					casting && active
						? `Casting to ${active.name}`
						: armed
							? "Waiting for something to play"
							: "Cast to a device"
				}
			>
				<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
					<path
						d="M1 18v3h3c0-1.66-1.34-3-3-3zm0-4v2c2.76 0 5 2.24 5 5h2c0-3.87-3.13-7-7-7zm0-4v2c4.97 0 9 4.03 9 9h2c0-6.08-4.93-11-11-11zm20-7H3c-1.1 0-2 .9-2 2v3h2V5h18v14h-7v2h7c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2z"
						fill="currentColor"
					/>
				</svg>
			</button>

			{open ? (
				<div className={css.castMenu} role="menu">
					{devices.length === 0 ? (
						<div className={css.castNote}>Looking for devices...</div>
					) : (
						devices.map(function (device) {
							return (
								<button
									key={device.id}
									type="button"
									role="menuitem"
									disabled={!canCast}
									className={classnames(css.menuItem, {
										[css.castItemOn]: device.id === target && casting,
									})}
									onClick={() => {
										onSelect(device.id)
										setOpen(false)
									}}
								>
									{device.name}
								</button>
							)
						})
					)}

					{/* Archive shows come from embedded players rather than the stream,
					    so there is nothing to hand over. Saying so beats a menu that
					    looks live and does nothing. */}
					{!canCast && devices.length > 0 ? (
						<div className={css.castNote}>
							Pick a channel or mixtape first. Archive shows cannot be cast.
						</div>
					) : null}

					{note ? (
						<div className={css.castNote}>
							{status === "failed" ? (error ?? note) : note}
						</div>
					) : null}

					{armed && !casting && canCast ? (
						<div className={css.castNote}>Handing over the stream...</div>
					) : null}

					<div className={css.castMenuFoot}>
						{armed ? (
							<button
								type="button"
								className={css.menuItem}
								onClick={() => {
									onStop()
									setOpen(false)
								}}
							>
								Stop casting
							</button>
						) : null}
						<button type="button" className={css.menuItem} onClick={onRescan}>
							Search again
						</button>
					</div>
				</div>
			) : null}
		</div>
	)
}
