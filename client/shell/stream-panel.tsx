import classnames from "classnames"
import { useEffect, useRef } from "react"
import type { PlayerStatus } from "../lib/playback"
import { type StreamHealth, type StreamProbe, smooth } from "../lib/stream-info"
import css from "../shell.module.css"
import { STATUS_LABEL } from "./shared"

type PanelProps = {
	probe: StreamProbe | null
	loading: boolean
	health: StreamHealth
	status: PlayerStatus
	detailed: boolean
	onDetailed: (detailed: boolean) => void
	outputSampleRate: number | null
	// While a device holds the stream nothing is decoded here, so any statement
	// about the local output would describe a path the audio is not taking.
	casting: boolean
}

function HealthGraph(props: { health: StreamHealth; height: number }) {
	const { health, height } = props
	const canvas = useRef<HTMLCanvasElement | null>(null)

	useEffect(
		function () {
			const el = canvas.current
			if (!el) {
				return
			}

			const ctx = el.getContext("2d")
			if (!ctx) {
				return
			}

			function draw() {
				if (!el || !ctx) {
					return
				}
				const ratio = window.devicePixelRatio || 1
				const width = el.clientWidth
				// Laid out to nothing yet. Drawing now would size the bitmap to zero
				// and leave it that way until the next health sample arrives.
				if (width === 0) {
					return
				}
				// Use the prop rather than clientHeight so a change of size actually
				// redraws, instead of waiting for the next health sample.
				const h = height
				el.width = Math.round(width * ratio)
				el.height = Math.round(h * ratio)
				ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
				ctx.clearRect(0, 0, width, h)

				const points = health.history
				if (points.length === 0) {
					return
				}

				// The raw buffer trace is a sawtooth; smooth it so the graph shows the
				// trend rather than the sampling noise.
				const values = smooth(points.map((p) => p.buffered))

				// Scale to the largest value seen, with a floor so a healthy flat line
				// does not fill the frame and read as alarming.
				const peak = Math.max(4, ...values)
				const step = width / Math.max(1, values.length - 1)
				const y = (v: number) => h - (v / peak) * (h - 3) - 1

				// Smooth curve through the points rather than straight segments.
				function trace(c: CanvasRenderingContext2D) {
					c.moveTo(0, y(values[0]))
					for (let i = 1; i < values.length; i++) {
						const px = (i - 1) * step
						const cx = i * step
						const mid = (px + cx) / 2
						c.bezierCurveTo(
							mid,
							y(values[i - 1]),
							mid,
							y(values[i]),
							cx,
							y(values[i]),
						)
					}
				}

				ctx.beginPath()
				ctx.moveTo(0, h)
				ctx.lineTo(0, y(values[0]))
				trace(ctx)
				ctx.lineTo((values.length - 1) * step, h)
				ctx.closePath()
				ctx.fillStyle = "rgba(230, 0, 45, 0.16)"
				ctx.fill()

				ctx.beginPath()
				trace(ctx)
				ctx.strokeStyle = "#e6002d"
				ctx.lineWidth = 1.5
				ctx.lineJoin = "round"
				ctx.stroke()

				// Mark every moment the watchdog was reconnecting.
				ctx.fillStyle = "rgba(255, 176, 46, 0.85)"
				points.forEach(function (point, i) {
					if (point.reconnecting) {
						ctx.fillRect(i * step - 1, 0, 2, h)
					}
				})
			}

			draw()

			// A canvas bitmap does not resize with its element: the browser just
			// stretches whatever was drawn last. Without this the graph is only
			// correct at the width it happened to be drawn at, and every window
			// resize smears it until the next sample arrives a second later.
			const observer = new ResizeObserver(function () {
				draw()
			})
			observer.observe(el)
			return function () {
				observer.disconnect()
			}
		},
		[health, height],
	)

	return <canvas className={css.graph} style={{ height }} ref={canvas} />
}

function Stat(props: { label: string; value: string }) {
	return (
		<div className={css.stat}>
			<div className={css.statLabel}>{props.label}</div>
			<div className={css.statValue}>{props.value}</div>
		</div>
	)
}

function contentTypeLabel(contentType: string): string {
	return contentType.split(";")[0].trim() || "-"
}

export function StreamPanel(props: PanelProps) {
	const {
		probe,
		loading,
		health,
		status,
		detailed,
		onDetailed,
		outputSampleRate,
		casting,
	} = props

	const measured = probe?.measured ?? null
	const reported = probe?.reported ?? null

	// Only ever state the codec the frames actually prove. A Content-Type is a
	// claim, so it is shown as one, separately.
	const quality = measured
		? `${measured.bitrate} kbps · ${measured.sampleRate ? `${(measured.sampleRate / 1000).toFixed(1)} kHz` : "?"} · ${measured.channelMode}`
		: loading
			? "Probing…"
			: "Not measured"

	// A stream at one rate played on a device set to another is resampled by the
	// OS before it is heard. Only worth stating when both numbers are known.
	const streamRate = measured?.sampleRate ?? null
	const resampling =
		!casting && streamRate && outputSampleRate
			? {
					mismatched: Math.abs(streamRate - outputSampleRate) > 1,
					label:
						Math.abs(streamRate - outputSampleRate) > 1
							? `Device at ${(outputSampleRate / 1000).toFixed(1)} kHz · resampled from ${(streamRate / 1000).toFixed(1)} kHz`
							: `Device at ${(outputSampleRate / 1000).toFixed(1)} kHz · no resampling`,
				}
			: null

	const minutes = Math.floor(health.uptime / 60)
	const seconds = health.uptime % 60
	const uptime = minutes > 0 ? `${minutes}m ${seconds}s` : `${seconds}s`
	const window = Math.round((health.history.length * 500) / 1000)

	return (
		<section className={css.panel}>
			<div className={css.panelHead}>
				<span className={css.heading}>Stream</span>
				<button
					type="button"
					className={css.panelToggle}
					onClick={() => onDetailed(!detailed)}
				>
					{detailed ? "Minimal" : "Detailed"}
				</button>
			</div>

			<div className={css.panelQuality}>
				{measured ? measured.codec : loading ? "Reading stream…" : "Unverified"}
			</div>
			<div className={css.panelSub}>{quality}</div>
			{resampling ? (
				<div
					className={classnames(css.panelSub, {
						[css.resampling]: resampling.mismatched,
					})}
				>
					{resampling.label}
				</div>
			) : null}
			{resampling?.mismatched ? (
				<div className={css.settingHint}>
					Nothing this app can change: the rate is set by the operating system.
					Matching your output device to {(streamRate ?? 44100) / 1000} kHz in the
					system sound settings avoids it, though most video and games are 48 kHz and
					would then be the thing resampled instead.
				</div>
			) : null}

			<HealthGraph health={health} height={detailed ? 62 : 34} />
			<div className={css.graphLabel}>
				Buffer ahead · last {window}s · {health.buffered.toFixed(1)}s now
			</div>

			{detailed ? (
				<>
					<div className={css.stats}>
						<Stat label="Buffered" value={`${health.buffered.toFixed(1)}s`} />
						<Stat label="State" value={STATUS_LABEL[status]} />
						<Stat label="Uptime" value={uptime} />
						<Stat label="Reconnects" value={String(health.reconnects)} />
						<Stat
							label="Frames read"
							value={measured ? String(measured.frames) : "-"}
						/>
						<Stat label="Served by" value={reported?.station || "-"} />
						<Stat
							label="Device rate"
							value={
								outputSampleRate
									? `${(outputSampleRate / 1000).toFixed(1)} kHz`
									: "-"
							}
						/>
					</div>

					<div className={css.compare}>
						<div className={css.compareRow}>
							<span className={css.compareLabel}>Measured from audio</span>
							<span className={css.compareValue}>
								{measured
									? `${measured.codec}, ${measured.bitrate} kbps, ${measured.sampleRate} Hz, ${measured.channelMode}`
									: "could not decode frames"}
							</span>
						</div>
						<div className={css.compareRow}>
							<span className={css.compareLabel}>Reported by server</span>
							<span className={css.compareValue}>
								{reported
									? `${contentTypeLabel(reported.contentType)}${reported.bitrate ? `, ${reported.bitrate} kbps` : ""}${reported.sampleRate ? `, ${reported.sampleRate} Hz` : ""}`
									: "-"}
							</span>
						</div>
					</div>

					{probe?.edge ? <div className={css.panelFoot}>{probe.edge}</div> : null}
				</>
			) : null}
		</section>
	)
}
