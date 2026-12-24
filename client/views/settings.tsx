import classnames from "classnames"
import { APP_NAME } from "~/lib/brand"
import type { UpdateState } from "../lib/controls"
import type { AudioOutput } from "../lib/outputs"
import type { Preferences } from "../lib/preferences"
import css from "../shell.module.css"
import { type MenuAction, OutputOptions, isMac, updateOffer } from "../shell/shared"
import { USAGE_DOC } from "../shell/usage-note"

type SettingsProps = {
	outputs: AudioOutput[]
	outputDevice: string
	onOutputDevice: (id: string) => void
	onRefreshOutputs: () => void
	liveDelivery: "hls" | "direct"
	onLiveDelivery: (delivery: "hls" | "direct") => void
	mixtapeFormat: "mp3" | "aac"
	onMixtapeFormat: (format: "mp3" | "aac") => void
	preferences: Preferences
	onPreference: (change: Partial<Preferences>) => void
	openAtLogin: { available: boolean; on: boolean }
	onOpenAtLogin: (on: boolean) => void
	// Whether this copy has anywhere to send usage data. Without it there is
	// nothing to switch on or off.
	usageAvailable: boolean
	update: UpdateState | null
	onAction: (action: MenuAction) => void
	onExternal: (url: string) => void
}

// MOMENT_KEY in lib/transport.ts, as it is written on the keys.
export const MOMENT_KEYS = isMac
	? "Cmd + Option + Shift + M"
	: "Ctrl + Alt + Shift + M"

function Switch(props: {
	label: string
	on: boolean
	onChange: (on: boolean) => void
}) {
	return (
		<label className={css.switch}>
			<input
				type="checkbox"
				checked={props.on}
				onChange={(e) => props.onChange(e.target.checked)}
			/>
			{props.label}
		</label>
	)
}

export function SettingsView(props: SettingsProps) {
	const { update, onAction, preferences, onPreference, openAtLogin } = props
	const offer = updateOffer(update)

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
				<h2 className={css.settingName}>Starting up</h2>
				{openAtLogin.available ? (
					<Switch
						label="Open when the computer starts"
						on={openAtLogin.on}
						onChange={props.onOpenAtLogin}
					/>
				) : null}
				<Switch
					label="Play the last live channel when the app opens"
					on={preferences.playOnOpen}
					onChange={(playOnOpen) => onPreference({ playOnOpen })}
				/>
			</section>

			<section className={css.setting}>
				<h2 className={css.settingName}>Shows you follow</h2>
				<Switch
					label="Tell me when one comes on air"
					on={preferences.followAlerts}
					onChange={(followAlerts) => onPreference({ followAlerts })}
				/>
			</section>

			<section className={css.setting}>
				<h2 className={css.settingName}>Recordings</h2>
				<Switch
					label="Keep going: when one ends, play something similar"
					on={preferences.keepGoing}
					onChange={(keepGoing) => onPreference({ keepGoing })}
				/>
			</section>

			<section className={css.setting}>
				<h2 className={css.settingName}>Moments</h2>
				<Switch
					label={`Save the moment from any app with ${MOMENT_KEYS}`}
					on={preferences.momentKey}
					onChange={(momentKey) => onPreference({ momentKey })}
				/>
			</section>

			{props.usageAvailable ? (
				<section className={css.setting}>
					<h2 className={css.settingName}>Usage data</h2>
					<Switch
						label="Count me anonymously and report crashes"
						on={preferences.counts}
						onChange={(counts) => onPreference({ counts })}
					/>
					<Switch
						label="Share which features I use, and when"
						on={preferences.usage === "yes"}
						onChange={(on) => onPreference({ usage: on ? "yes" : "no" })}
					/>
					<p className={css.settingHint}>
						Never what you play or search for. Turning the second one off deletes
						what it sent.
					</p>
					<div className={css.settingControl}>
						<button
							type="button"
							className={css.button}
							onClick={() => props.onExternal(USAGE_DOC)}
						>
							See everything it sends
						</button>
					</div>
				</section>
			) : null}

			<section className={css.setting}>
				<h2 className={css.settingName}>About</h2>
				<p className={css.settingHint}>
					{APP_NAME}
					{update ? ` ${update.current}` : ""}. An unofficial player, not made or
					supported by NTS.
				</p>
				<Switch
					label="Install updates automatically"
					on={preferences.autoUpdate}
					onChange={(autoUpdate) => onPreference({ autoUpdate })}
				/>
				{update?.status === "downloading" ? (
					<p className={css.settingHint}>Downloading {update.latest}…</p>
				) : null}
				{update?.status === "ready" ? (
					<p className={css.settingHint}>
						{update.latest} is ready, and goes in when you next quit.
					</p>
				) : null}
				<div className={css.settingControl}>
					{offer ? (
						<button
							type="button"
							className={classnames(css.button, css.buttonActive)}
							onClick={() => onAction(offer.id)}
						>
							{offer.label}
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
