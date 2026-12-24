import classnames from "classnames"
import type { UpdateState } from "../lib/controls"
import type { AudioOutput } from "../lib/outputs"
import css from "../shell.module.css"
import { type MenuAction, OutputOptions } from "../shell/shared"

type SettingsProps = {
	outputs: AudioOutput[]
	outputDevice: string
	onOutputDevice: (id: string) => void
	onRefreshOutputs: () => void
	liveDelivery: "hls" | "direct"
	onLiveDelivery: (delivery: "hls" | "direct") => void
	mixtapeFormat: "mp3" | "aac"
	onMixtapeFormat: (format: "mp3" | "aac") => void
	update: UpdateState | null
	onAction: (action: MenuAction) => void
}

export function SettingsView(props: SettingsProps) {
	const { update, onAction } = props

	return (
		<div className={css.settings}>
			<h1 className={css.heading}>Settings</h1>

			<section className={css.setting}>
				<label className={css.settingName} htmlFor="setting-output">
					Play through
				</label>
				<div className={css.settingControl}>
					<select
						id="setting-output"
						className={css.select}
						value={props.outputDevice}
						onChange={(e) => props.onOutputDevice(e.target.value)}
					>
						<OutputOptions outputs={props.outputs} />
					</select>
					<button
						type="button"
						className={css.button}
						onClick={props.onRefreshOutputs}
					>
						Refresh
					</button>
				</div>
			</section>

			<section className={css.setting}>
				<label className={css.settingName} htmlFor="setting-delivery">
					Live radio
				</label>
				<div className={css.settingControl}>
					<select
						id="setting-delivery"
						className={css.select}
						value={props.liveDelivery}
						onChange={(e) =>
							props.onLiveDelivery(e.target.value === "direct" ? "direct" : "hls")
						}
					>
						<option value="hls">Steady (recommended)</option>
						<option value="direct">Closest to live</option>
					</select>
				</div>
				<p className={css.settingHint}>
					Steady runs about a minute behind and plays through short internet drops.
					Closest to live is a few seconds behind, but you will hear every drop.
				</p>
			</section>

			<section className={css.setting}>
				<label className={css.settingName} htmlFor="setting-format">
					Mixtape format
				</label>
				<div className={css.settingControl}>
					<select
						id="setting-format"
						className={css.select}
						value={props.mixtapeFormat}
						onChange={(e) =>
							props.onMixtapeFormat(e.target.value === "aac" ? "aac" : "mp3")
						}
					>
						<option value="mp3">MP3</option>
						<option value="aac">AAC</option>
					</select>
				</div>
				<p className={css.settingHint}>
					AAC is used only for the mixtapes NTS publishes in it.
				</p>
			</section>

			<section className={css.setting}>
				<h2 className={css.settingName}>About</h2>
				<p className={css.settingHint}>
					NTS Desktop{update ? ` ${update.current}` : ""}. An unofficial player, not
					made or supported by NTS.
				</p>
				<div className={css.settingControl}>
					{update?.newer ? (
						<button
							type="button"
							className={classnames(css.button, css.buttonActive)}
							onClick={() => onAction("open-releases")}
						>
							Get {update.latest}
						</button>
					) : null}
					<button
						type="button"
						className={css.button}
						onClick={() => onAction("report-problem")}
					>
						Report a problem
					</button>
					<button
						type="button"
						className={css.button}
						onClick={() => onAction("open-logs")}
					>
						Show crash log
					</button>
				</div>
			</section>
		</div>
	)
}
