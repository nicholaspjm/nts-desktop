import { app } from "electron"
import { autoUpdater } from "electron-updater"

import * as diagnostics from "./diagnostics"
import * as usage from "./usage"

export type UpdateState = {
	current: string
	latest: string | null
	// "ready" means it is downloaded and installs on the next quit.
	status: "none" | "available" | "downloading" | "ready" | "failed"
}

const FIRST_CHECK = 20_000
const EVERY = 6 * 60 * 60 * 1000

let state: UpdateState = { current: "", latest: null, status: "none" }
let announce: (state: UpdateState) => void = () => {}

function set(next: Partial<UpdateState>) {
	state = { ...state, ...next }
	announce(state)
}

export const current = (): UpdateState => ({ ...state, current: app.getVersion() })

/**
 * Keeps the app up to date without getting in the way of the radio.
 *
 * A new version downloads in the background and goes in when the app is next
 * quit. Nothing restarts by itself: that would stop whatever is playing.
 */
export function start(
	automatic: boolean,
	onChange: (state: UpdateState) => void,
): void {
	announce = onChange
	state.current = app.getVersion()

	// A copy from the Microsoft Store is updated by the Store, and one running
	// from source has nothing to update.
	if (!app.isPackaged || process.windowsStore) {
		return
	}

	autoUpdater.logger = null
	autoUpdater.autoInstallOnAppQuit = true
	setAutomatic(automatic)

	autoUpdater.on("update-available", (info) =>
		set({
			latest: info.version,
			status: autoUpdater.autoDownload ? "downloading" : "available",
		}),
	)
	autoUpdater.on("update-downloaded", (info) =>
		set({ latest: info.version, status: "ready" }),
	)
	autoUpdater.on("error", function (error) {
		// Being offline is not a fault. Failing part way through one is, and then
		// the way to get it by hand is offered instead.
		if (state.status === "downloading") {
			diagnostics.record("update failed", String(error))
			usage.problem("update-failed", "update", String(error))
			set({ status: "failed" })
		}
	})

	setTimeout(check, FIRST_CHECK)
	setInterval(check, EVERY)
}

export function setAutomatic(automatic: boolean): void {
	autoUpdater.autoDownload = automatic
}

function check() {
	if (state.status === "ready" || state.status === "downloading") {
		return
	}
	autoUpdater.checkForUpdates().catch(() => {})
}

/** Downloads one that was only announced. */
export function download(): void {
	if (state.status !== "available") {
		return
	}
	set({ status: "downloading" })
	autoUpdater.downloadUpdate().catch(() => {})
}

/** Quits, installs and opens again. Only ever because someone pressed it. */
export function install(): void {
	autoUpdater.quitAndInstall(true, true)
}
