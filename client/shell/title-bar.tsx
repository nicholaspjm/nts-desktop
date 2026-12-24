import classnames from "classnames"
import { useEffect, useRef, useState } from "react"
import type { CastDevice, CastStatus } from "../lib/cast"
import type { UpdateState } from "../lib/controls"
import type { AudioOutput } from "../lib/outputs"
import css from "../shell.module.css"
import { CastButton } from "./cast-button"
import { type MenuAction, type WindowAction, isMac } from "./shared"

type TitleBarProps = {
	onMini: () => void
	onAction: (action: MenuAction) => void
	onWindow: (action: WindowAction) => void
	update: UpdateState | null
	// Where the sound comes out. Both live up here now: the bottom bar was
	// carrying two controls that are set once and then left alone, which is
	// what a menu is for.
	outputs: AudioOutput[]
	outputDevice: string
	onOutputDevice: (id: string) => void
	onRefreshOutputs: () => void
	castDevices: CastDevice[]
	castTarget: string | null
	castingNow: boolean
	canCast: boolean
	castStatus: CastStatus
	castError?: string
	onOpenCast: () => void
	onCloseCast: () => void
	onCast: (deviceId: string) => void
	onStopCast: () => void
	onRescanCast: () => void
}

export function TitleBar(props: TitleBarProps) {
	const {
		onAction,
		onWindow,
		onMini,
		update,
		outputs,
		outputDevice,
		onOutputDevice,
		onRefreshOutputs,
		castDevices,
		castTarget,
		castingNow,
		canCast,
		castStatus,
		castError,
		onOpenCast,
		onCloseCast,
		onCast,
		onStopCast,
		onRescanCast,
	} = props
	const [open, setOpen] = useState(false)
	const menu = useRef<HTMLDivElement | null>(null)

	useEffect(
		function () {
			if (!open) {
				return
			}

			function dismiss(evt: MouseEvent) {
				if (menu.current?.contains(evt.target as Node)) {
					return
				}
				setOpen(false)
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

	const items: Array<{ id: MenuAction; label: string }> = [
		{ id: "explore", label: "Explore on nts.live" },
		{ id: "schedule", label: "Schedule on nts.live" },
		{ id: "report-problem", label: "Report a problem" },
		{ id: "open-logs", label: "Show crash log" },
		{ id: "reload", label: "Reload" },
		{ id: "quit", label: "Quit" },
	]

	if (update?.newer) {
		items.unshift({
			id: "open-releases",
			label: `Update available: ${update.latest}`,
		})
	}

	return (
		<header className={classnames(css.titlebar, { [css.titlebarMac]: isMac })}>
			<div className={css.menuWrap} ref={menu}>
				<button
					type="button"
					className={css.iconButton}
					aria-label="Menu"
					onClick={() => setOpen((x) => !x)}
				>
					<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
						<circle cx="3" cy="8" r="1.4" fill="currentColor" />
						<circle cx="8" cy="8" r="1.4" fill="currentColor" />
						<circle cx="13" cy="8" r="1.4" fill="currentColor" />
					</svg>
					{update?.newer ? <span className={css.updateDot} /> : null}
				</button>

				{open ? (
					<div className={css.menu}>
						{/* Output first, because it is the only thing here that changes
						    what you hear. Devices are listed rather than put in a select,
						    so the menu is one kind of thing to click all the way down. */}
						<div className={css.menuHeading}>
							Output
							<button
								type="button"
								className={css.menuRefresh}
								onClick={onRefreshOutputs}
								title="Look for audio devices again"
							>
								Refresh
							</button>
						</div>

						<button
							type="button"
							className={classnames(css.menuItem, {
								[css.menuItemOn]: outputDevice === "",
							})}
							onClick={() => {
								setOpen(false)
								onOutputDevice("")
							}}
						>
							System default
						</button>

						{outputs
							.filter((o) => o.id !== "default")
							.map(function (output) {
								return (
									<button
										key={output.id}
										type="button"
										className={classnames(css.menuItem, {
											[css.menuItemOn]: outputDevice === output.id,
										})}
										onClick={() => {
											setOpen(false)
											onOutputDevice(output.id)
										}}
									>
										{output.label}
									</button>
								)
							})}

						<div className={css.menuRule} />

						{items.map(function (item) {
							return (
								<button
									key={item.id}
									type="button"
									className={classnames(css.menuItem, {
										[css.menuItemHighlight]: item.id === "open-releases",
									})}
									onClick={() => {
										setOpen(false)
										onAction(item.id)
									}}
								>
									{item.label}
								</button>
							)
						})}
					</div>
				) : null}
			</div>

			<button
				type="button"
				className={css.iconButton}
				aria-label="Mini player"
				title="Mini player"
				onClick={onMini}
			>
				<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
					<rect
						x="1.5"
						y="3"
						width="13"
						height="10"
						stroke="currentColor"
						strokeWidth="1.2"
						fill="none"
					/>
					<rect x="7.5" y="7.5" width="5.5" height="4" fill="currentColor" />
				</svg>
			</button>

			<CastButton
				devices={castDevices}
				target={castTarget}
				casting={castingNow}
				canCast={canCast}
				onClose={onCloseCast}
				status={castStatus}
				error={castError}
				onOpen={onOpenCast}
				onSelect={onCast}
				onStop={onStopCast}
				onRescan={onRescanCast}
			/>

			<div className={css.drag} />

			<div className={classnames(css.windowControls, { [css.hidden]: isMac })}>
				<button
					type="button"
					className={css.iconButton}
					aria-label="Minimise"
					onClick={() => onWindow("minimize")}
				>
					<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
						<rect x="1" y="5.5" width="10" height="1" fill="currentColor" />
					</svg>
				</button>
				<button
					type="button"
					className={css.iconButton}
					aria-label="Maximise"
					onClick={() => onWindow("maximize")}
				>
					<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
						<rect
							x="1.5"
							y="1.5"
							width="9"
							height="9"
							fill="none"
							stroke="currentColor"
						/>
					</svg>
				</button>
				<button
					type="button"
					className={classnames(css.iconButton, css.closeButton)}
					aria-label="Close"
					onClick={() => onWindow("close")}
				>
					<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
						<path d="M2 2 L10 10 M10 2 L2 10" stroke="currentColor" fill="none" />
					</svg>
				</button>
			</div>
		</header>
	)
}
