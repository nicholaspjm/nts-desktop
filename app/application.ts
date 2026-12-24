import EventEmitter from "node:events"
import path from "node:path"
import bplist from "bplist-parser"
import {
	BrowserWindow,
	type IpcMainEvent,
	type IpcMainInvokeEvent,
	Menu,
	type MenuItemConstructorOptions,
	type NativeImage,
	Notification,
	Tray,
	app,
	dialog,
	globalShortcut,
	ipcMain,
	nativeImage,
	shell,
	webFrameMain,
} from "electron"
import serve from "electron-serve"

import type { Library } from "~/lib/library"
import { type Command, MOMENT_KEY, type Transport } from "~/lib/transport"
import type { ProblemArea, UsageEvent } from "~/lib/usage"
import { serialise } from "./atomic"
import { type CastDevice, CastDiscovery, type CastMedia, CastSession } from "./cast"
import * as diagnostics from "./diagnostics"
import {
	hookFrame,
	installPermissionHandlers,
	isPlayerFrame,
	routeFrames,
} from "./frame-audio"
import * as history from "./history"
import * as library from "./library"
import * as preferences from "./preferences"
import { show } from "./show"
import { probeStream } from "./stream-probe"
import { playbackItems } from "./tray-menu"
import * as updates from "./updates"
import * as usage from "./usage"
import * as windowState from "./window-state"

import { APP_NAME } from "~/lib/brand"
import appIcon from "../logos/logo.png"
import menubarOne from "../logos/menu-one.png"
import menubarTwo from "../logos/menu-two.png"
import menubar from "../logos/menu.png"

const loadURL = serve({ directory: "client" })

const SHOWS = "https://www.nts.live/shows/"

// Closing the window normally just hides it so playback survives. This flips
// once the user genuinely quits, letting the window close for real.
let quitting = false

export class NTSApplication {
	window: BrowserWindow
	tray: Tray
	evts: EventEmitter
	production: boolean
	castDiscovery: CastDiscovery
	castSession: CastSession | null = null
	// Bounds to put back when leaving the mini player, and whether it is on.
	mini = false
	// Bumped per open so a slow show cannot land after a newer one was asked for.
	private openRequest = 0
	// Preference writes queue behind each other rather than racing on one file.
	private preferenceWrites = serialise((err) =>
		diagnostics.record("preferences write failed", String(err)),
	)
	// The label of the chosen output device. A label rather than an id because
	// the players are cross-origin and ids do not survive that boundary.
	private outputLabel = ""
	// Repeated crashes in a short window mean reloading is not helping.
	private crashes = 0
	private lastCrash = 0
	private normalBounds: Electron.Rectangle | null = null
	private transport: Transport = {
		playing: false,
		title: "",
		channel: null,
		saveable: false,
		onAir: ["", ""],
	}
	private momentKey = false
	private momentKeyTaken = false

	constructor(production: boolean) {
		this.window = makeWindow()
		this.tray = makeTray()
		this.evts = new EventEmitter()
		this.production = production
		this.castDiscovery = new CastDiscovery((devices) => {
			this.send("cast-devices", devices)
		})
	}

	/** Sends to the renderer only while there is a live window to receive it. */
	private send(channel: string, payload: unknown): void {
		if (!this.window.isDestroyed()) {
			this.window.webContents.send(channel, payload)
		}
	}

	async init() {
		this.tray.on("click", () => {
			usage.used("tray")
			this.toggle()
		})
		this.tray.on("right-click", () => {
			usage.used("tray")
			this.openMenu()
		})

		// @ts-expect-error: only supported on macOS
		this.tray.on("drop-text", (_evt: IpcMainEvent, url: string) => this.openURL(url))

		// @ts-expect-error: only supported on macOS
		this.tray.on("drop-files", (_evt: IpcMainEvent, files: string[]) =>
			this.openFile(files[0]),
		)

		this.evts.on("error", (message: string) => this.showNotification(message))

		ipcMain.on("init", this.syncPreferences.bind(this))

		ipcMain.on("explore", () => this.openExplore())
		ipcMain.on("playing", this.handlePlaying.bind(this))
		ipcMain.on("transport", (_evt: IpcMainEvent, transport: Transport) => {
			this.transport = transport
			this.syncMomentKey()
		})
		// The interface says so itself when it can be seen.
		ipcMain.on("moment-saved", (_evt: IpcMainEvent, title: string) => {
			if (!this.window.isFocused()) {
				new Notification({
					title: "Saved to Moments",
					body: title,
					silent: true,
				}).show()
			}
		})
		ipcMain.on(
			"preferences",
			(_evt: IpcMainEvent, prefs: preferences.Preferences) => {
				void this.storePreferences(prefs)
				this.applyPreferences(prefs)
			},
		)

		// Favourites, moments, the queue and where each recording was left. The
		// interface owns it while running, so this only reads it once and saves it.
		ipcMain.handle("library", () => library.read())
		ipcMain.on("library-save", (_evt: IpcMainEvent, next: Library) => {
			void library.write(next)
		})

		// The details of a show without going to its page, which is what the queue
		// needs to move on by itself.
		ipcMain.handle("show-info", async (_evt: IpcMainInvokeEvent, url: string) => {
			if (!url.startsWith(SHOWS)) {
				return null
			}
			return show(url).catch(() => null)
		})

		// A followed show has come on air.
		ipcMain.on(
			"follow-alert",
			(_evt: IpcMainEvent, alert: { name: string; channel: 1 | 2 }) => {
				const notification = new Notification({
					title: `${alert.name} is on NTS ${alert.channel}`,
					body: "Click to listen.",
				})
				notification.on("click", () => {
					this.open()
					this.send("play-channel", alert.channel)
				})
				notification.show()
			},
		)

		// The system holds this one, since it can be changed there as well.
		ipcMain.handle("open-at-login", () => ({
			available: canOpenAtLogin(),
			on: opensAtLogin(),
		}))
		ipcMain.on("open-at-login", (_evt: IpcMainEvent, on: boolean) => {
			if (canOpenAtLogin()) {
				app.setLoginItemSettings({ openAtLogin: on, args: [AT_LOGIN] })
			}
		})

		ipcMain.handle("is-open", () => this.isOpen())
		ipcMain.handle("usage-available", () => usage.available)
		ipcMain.on("usage", (_evt: IpcMainEvent, event: UsageEvent) => {
			usage.record(event)
		})
		ipcMain.on(
			"usage-problem",
			(
				_evt: IpcMainEvent,
				p: { area: ProblemArea; message: string; stack?: string },
			) => {
				usage.problem("error", p.area, p.message, p.stack)
			},
		)

		// The window has no frame, so its controls live in the renderer.
		ipcMain.on("window", (_evt: IpcMainEvent, action: string) => {
			if (action === "minimize") {
				this.window.minimize()
				return
			}
			if (action === "maximize") {
				if (this.window.isMaximized()) {
					this.window.unmaximize()
				} else {
					this.window.maximize()
				}
				return
			}
			if (action === "close") {
				this.close()
				return
			}
			if (action === "mini") {
				this.toggleMini()
			}
		})

		// Read the broadcast parameters from the stream's ICY headers. This has to
		// happen in the main process: the relay's 302 carries no CORS headers, so
		// the renderer cannot read them, and requesting them from there in CORS
		// mode breaks the audio load outright.
		ipcMain.handle("stream-info", (_evt: IpcMainInvokeEvent, url: string) =>
			probeStream(url),
		)

		// Casting. Discovery only runs while someone is looking at the list, so
		// the app is not holding a multicast socket open for a feature most
		// sessions never use.
		ipcMain.handle("cast-discover", () => {
			this.castDiscovery.start()
			return this.castDiscovery.list()
		})

		ipcMain.on("cast-rescan", () => this.castDiscovery.rescan())

		ipcMain.handle(
			"cast-start",
			(_evt: IpcMainInvokeEvent, deviceId: string, media: CastMedia) => {
				const device = this.castDiscovery
					.list()
					.find((d: CastDevice) => d.id === deviceId)
				if (!device) {
					return {
						started: false,
						reason: "that device is no longer on the network",
					}
				}
				this.startCast(device, media)
				return { started: true }
			},
		)

		ipcMain.on("cast-stop", () => this.stopCast())

		// Routes the embedded players to the chosen output. The renderer sends the
		// device's label rather than its id, because ids are salted per origin and
		// the app's id means nothing inside the player's frame.
		ipcMain.on("frame-output", (_evt: IpcMainEvent, label: string) => {
			this.outputLabel = label
			this.applyFrameOutput()
		})

		// The local element is not in the audio path while casting, so the app's
		// own volume control has to reach the device or it silently does nothing.
		ipcMain.on(
			"cast-volume",
			(_evt: IpcMainEvent, level: number, muted: boolean) => {
				this.castSession?.setVolume(level, muted)
			},
		)

		// Releases the multicast socket when the picker closes. Holding it open
		// for the rest of the session was the thing making discovery on-demand
		// was supposed to avoid.
		ipcMain.on("cast-discover-stop", () => {
			if (!this.castSession) {
				this.castDiscovery.stop()
			}
		})

		// Search results and the paste box both land here. openURL already
		// validates that it is an nts.live show URL.
		ipcMain.on("open-url", (_evt: IpcMainEvent, url: string) => this.openURL(url))

		// Only ever hand the browser links to NTS or to the services that actually
		// host the archive audio.
		const EXTERNAL_ALLOWED = [
			"https://www.nts.live/",
			"https://nts.live/",
			"https://www.mixcloud.com/",
			"https://mixcloud.com/",
			"https://soundcloud.com/",
			"https://www.soundcloud.com/",
			"https://github.com/nicholaspjm/nts-desktop/",
		]
		ipcMain.on("open-external", (_evt: IpcMainEvent, url: string) => {
			if (EXTERNAL_ALLOWED.some((prefix) => url.startsWith(prefix))) {
				shell.openExternal(url)
			}
		})

		// Listening history, recorded from the renderer since only it knows what
		// is actually playing.
		ipcMain.on(
			"history-add",
			async (
				_evt: IpcMainEvent,
				entry: { name: string; kind: string; detail?: string; url?: string },
			) => {
				const added = await history.add({
					name: entry.name,
					kind:
						entry.kind === "mixtape" || entry.kind === "channel"
							? entry.kind
							: "archive",
					detail: entry.detail,
					url: entry.url?.startsWith(SHOWS) ? entry.url : undefined,
				})
				if (added) {
					this.send("history-changed", null)
				}
			},
		)
		ipcMain.handle("history", () => history.read())
		ipcMain.on("history-clear", () => this.clearHistory())

		ipcMain.handle("update", () => updates.current())
		ipcMain.on("update-download", () => updates.download())
		ipcMain.on("update-install", () => {
			// Closing the window only hides it unless the app is on its way out.
			quitting = true
			usage.used("update-install")
			updates.install()
		})

		ipcMain.on("report-problem", () => {
			usage.used("report-bug")
			shell.openExternal(reportURL())
		})
		ipcMain.on("open-releases", () =>
			shell.openExternal(
				"https://github.com/nicholaspjm/nts-desktop/releases/latest",
			),
		)
		ipcMain.on("open-logs", () => shell.showItemInFolder(diagnostics.logPath()))

		ipcMain.on("schedule", () => this.openSchedule())
		ipcMain.on("reload", () => this.reload())
		ipcMain.on("quit", () => app.quit())

		// @ts-expect-error: only supported on macOS
		app.on("open-file", (_evt: IpcMainEvent, filename: string) =>
			this.openFile(filename),
		)
		app.on("before-quit", () => {
			quitting = true
		})
		app.on("will-quit", () => {
			// Leaves the device playing on purpose: it fetches the stream itself,
			// so quitting the app is no reason to silence the speaker. Only the
			// local resources are released.
			this.castDiscovery.stop()
			// After the window has gone, since it reports what was playing as it goes.
			usage.close()
		})
		app.on("activate", () => this.open())

		// No File/Edit/View strip: those actions live behind the overflow menu.
		// macOS is different: removing the application menu also removes Cmd+Q,
		// Cmd+W and clipboard shortcuts, so keep a standard minimal one there.
		Menu.setApplicationMenu(mac ? makeAppMenu() : null)

		// A dead renderer left a black window and no way back, which for an app
		// whose point is not stopping is the worst state it can be in. Reloading
		// costs the current view and whatever was playing, but a listener can
		// press play again; they cannot revive a blank window.
		// Has to be in place before any player frame loads, since it decides what
		// the frame is allowed to see.
		installPermissionHandlers()

		// Hooked as early as the frame can be reached, because the widget's audio
		// has to be captured as it is constructed rather than found afterwards.
		this.window.webContents.on(
			"did-frame-navigate",
			(_evt, _url, _code, _status, isMainFrame, processId, frameRoutingId) => {
				if (isMainFrame) {
					return
				}
				const frame = webFrameMain.fromId(processId, frameRoutingId)
				if (!frame || !isPlayerFrame(frame)) {
					return
				}
				hookFrame(frame).then(() => this.applyFrameOutput())
			},
		)

		this.window.webContents.on("render-process-gone", (_evt, details) => {
			diagnostics.record(
				"renderer gone",
				`reason=${details.reason} exitCode=${details.exitCode}`,
			)
			usage.problem(
				"crash",
				"renderer",
				`${details.reason}, exit code ${details.exitCode}`,
			)

			// Reloading straight into the same crash would spin forever, so give
			// up after a few in quick succession and leave the window alone with
			// the reason written to the log.
			const now = Date.now()
			if (now - this.lastCrash > CRASH_WINDOW) {
				this.crashes = 0
			}
			this.lastCrash = now
			this.crashes += 1

			if (this.crashes > CRASH_LIMIT) {
				diagnostics.record(
					"renderer gone",
					`crashed ${this.crashes} times in quick succession, not reloading again`,
				)
				return
			}

			this.window.webContents.reload()
		})
		this.window.webContents.on("unresponsive", () => {
			diagnostics.record("renderer unresponsive", "window stopped responding")
			usage.problem("hang", "renderer", "window stopped responding")
		})
		this.window.webContents.on("preload-error", (_evt, preloadPath, error) => {
			diagnostics.record("preload error", `${preloadPath}: ${error?.message}`)
		})

		// Nothing here opens a window or leaves the app's own page. The embedded
		// players are other people's code, so neither is left to them to decide.
		this.window.webContents.setWindowOpenHandler(() => ({ action: "deny" }))
		this.window.webContents.on("will-navigate", (evt, url) => {
			const home = this.production ? "app://-" : "http://localhost:5173"
			if (new URL(url).origin !== new URL(home).origin && !url.startsWith(home)) {
				evt.preventDefault()
			}
		})

		windowState.remember(this.window, () => this.mini)

		// It may be a while before anyone is back, if they come back at all. The
		// wait lets the page say how long it was looked at first.
		const away = () => {
			this.send("away", null)
			setTimeout(() => void usage.flush(), 1000)
		}
		this.window.on("hide", away)
		this.window.on("minimize", away)
		this.window.on("restore", () => this.send("open", null))
		this.window.on("show", () => this.send("open", null))

		const prefs = await preferences.read()
		await usage.start({
			counts: prefs.counts && prefs.noticeSeen,
			detailed: prefs.usage === "yes",
		})
		this.momentKey = prefs.momentKey
		updates.start(prefs.autoUpdate, (state) => this.send("update", state))

		await this.loadClient()

		// A real app window, so show it on launch rather than waiting for a click
		// on a tray icon Windows tends to bury in the overflow flyout anyway. Not
		// when the computer opened it, since nobody asked to look at it.
		if (!startedAtLogin()) {
			this.open()
		}
	}

	/** Puts a changed setting into effect in this half of the app. */
	applyPreferences(prefs: preferences.Preferences) {
		updates.setAutomatic(prefs.autoUpdate)
		this.momentKey = prefs.momentKey
		this.syncMomentKey()
		usage.setCounting(prefs.counts && prefs.noticeSeen)
		usage.setDetailed(prefs.usage === "yes")
		if (this.isOpen()) {
			void usage.active()
		}
	}

	/**
	 * Holds the shortcut only while something is playing.
	 *
	 * It is taken from every other app for as long as it is held, so it is let go
	 * of as soon as there is no moment to save.
	 */
	private syncMomentKey(): void {
		const wanted = this.momentKey && this.transport.playing
		if (wanted === globalShortcut.isRegistered(MOMENT_KEY)) {
			return
		}
		if (!wanted) {
			globalShortcut.unregister(MOMENT_KEY)
			return
		}
		const got = globalShortcut.register(MOMENT_KEY, () =>
			this.run("save-moment-key"),
		)
		if (!got && !this.momentKeyTaken) {
			this.momentKeyTaken = true
			diagnostics.record("shortcut unavailable", "another app is using it")
		}
	}

	/** Asks the interface to do something, since it is what does the playing. */
	private run(command: Command): void {
		this.send("command", command)
	}

	async loadClient() {
		if (this.production) {
			await loadURL(this.window)
			this.window.loadURL("app://-")
		} else {
			this.window.loadURL("http://localhost:5173")
		}
	}

	isOpen() {
		return this.window.isVisible() && !this.window.isMinimized()
	}

	/**
	 * Hands a device the stream URL and watches what it does with it.
	 *
	 * Any existing session is stopped first: two receivers playing the same
	 * radio station a few seconds apart is worse than either alone.
	 */
	startCast(device: CastDevice, media: CastMedia): void {
		this.stopCast()

		this.castSession = new CastSession(device, media, (state) => {
			this.send("cast-state", state)
		})
		this.castSession.start()
	}

	stopCast(): void {
		this.castSession?.stop()
		this.castSession = null
	}

	/**
	 * Shrinks to a small always-on-top strip, and back.
	 *
	 * The app this grew out of was a 360x270 popup, and that shape is genuinely
	 * better when the radio is background listening rather than the thing being
	 * looked at. It is a mode rather than a replacement: the full window is still
	 * one click away, and its size and position are put back exactly.
	 *
	 * The main process owns this rather than the renderer, because the window is
	 * the thing being changed and two sources of truth for "is it small" would
	 * drift the moment either side missed a message.
	 */
	toggleMini(): void {
		this.mini = !this.mini

		if (this.mini) {
			this.normalBounds = this.window.getBounds()

			// The floor has to come down before the size can, or setBounds is
			// silently clamped to the full window's minimum and nothing happens.
			this.window.setMinimumSize(MINI_WIDTH, MINI_HEIGHT)
			this.window.setResizable(false)
			this.window.setMaximizable(false)

			// Keep it near where the window was rather than jumping to a corner,
			// while making sure it stays on a screen the user can actually see.
			const previous = this.normalBounds
			this.window.setBounds({
				x: previous.x,
				y: previous.y,
				width: MINI_WIDTH,
				height: MINI_HEIGHT,
			})

			// The point of a mini player is that it stays visible over the work
			// being done, which is exactly what the popup did.
			this.window.setAlwaysOnTop(true, "floating")
		} else {
			this.window.setAlwaysOnTop(false)
			this.window.setResizable(true)
			this.window.setMaximizable(true)
			this.window.setMinimumSize(MAIN_MIN_WIDTH, MAIN_MIN_HEIGHT)

			if (this.normalBounds) {
				this.window.setBounds(this.normalBounds)
				this.normalBounds = null
			}
		}

		this.send("mini", this.mini)
	}

	/**
	 * Points every embedded player at the chosen output device.
	 *
	 * Retried briefly because a widget that is still loading has not created the
	 * thing that carries its audio yet. The hook applies the choice to anything
	 * built after this runs, so the retries only have to cover a frame that was
	 * not yet reachable at all.
	 */
	applyFrameOutput(attempt = 0): void {
		if (this.window.isDestroyed()) {
			return
		}

		void routeFrames(this.window.webContents, this.outputLabel)

		if (attempt < FRAME_OUTPUT_TRIES) {
			setTimeout(() => this.applyFrameOutput(attempt + 1), FRAME_OUTPUT_DELAY)
		}
	}

	close() {
		setTimeout(() => this.window.hide(), 10)
	}

	handlePlaying(_evt: IpcMainEvent, channel: 1 | 2 | string | null) {
		if (channel !== null) {
			void usage.active()
		}
		if (channel === 1 || channel === 2) {
			this.setIcon(channel)
			return
		}
		this.clearIcon()
	}

	setIcon(channel: 1 | 2) {
		const icon = makeIcon(channel === 1 ? menubarOne : menubarTwo)
		this.tray.setImage(icon)
	}

	clearIcon() {
		const icon = makeIcon(menubar)
		this.tray.setImage(icon)
	}

	open() {
		this.window.webContents.send("open")
		void usage.active()

		// This is an ordinary application window now, so it keeps whatever size
		// and position the user left it at. No tray-relative placement, which was
		// never reliable across displays running at different scale factors.
		if (this.window.isMinimized()) {
			this.window.restore()
		}

		this.window.show()
		this.window.focus()
	}

	async syncPreferences() {
		const prefs = await preferences.read()
		this.window.webContents.send("preferences", prefs)
	}

	toggle() {
		if (this.isOpen()) {
			this.close()
		} else {
			this.open()
		}
	}

	reload() {
		this.window.reload()
	}

	async openMenu() {
		const menu = await makeMenu(
			this,
			playbackItems(this.transport, this.momentKey, (command) => this.run(command)),
		)
		this.tray.popUpContextMenu(menu)
	}

	async openFile(filename: string) {
		if (!filename.endsWith(".webloc")) {
			this.evts.emit("error", `${APP_NAME} can only open .webloc files`)
			return
		}

		const content = await bplist.parseFile(filename)
		const url = content[0].URL
		app.addRecentDocument(filename)
		this.openURL(url)
	}

	async openURL(url: string) {
		if (!url.startsWith(SHOWS)) {
			this.evts.emit("error", "Please use a valid NTS show URL")
			return
		}

		// Only the most recent request may deliver. Opening a show takes long
		// enough to notice, which is long enough to click a second one, and
		// without this the answer that arrives last wins rather than the one that
		// was asked for last. That is not a rare race: a slower show reliably
		// overwrites a faster one clicked after it, so the wrong show loads every
		// time that pairing comes up.
		this.openRequest += 1
		const request = this.openRequest

		// Told immediately so the click has a visible effect. The renderer cannot
		// work this out for itself: the fetch happens here, and until now the only
		// thing it ever heard about was the finished result.
		this.send("opening-show", url)

		let data: Awaited<ReturnType<typeof show>>
		try {
			data = await show(url)
		} catch (err) {
			if (request === this.openRequest) {
				this.send("open-show-failed", url)
				this.evts.emit("error", "That show could not be loaded")
			}
			return
		}

		if (request !== this.openRequest) {
			return
		}

		this.send("open-show", data)
	}

	async clearHistory() {
		await history.clear()
		this.send("history-changed", null)
	}

	async browse() {
		const { filePaths, canceled } = await dialog.showOpenDialog({
			message: "Select a link to an archive show",
			properties: ["openFile"],
			filters: [{ name: "links", extensions: ["webloc"] }],
		})

		if (canceled) {
			return
		}

		this.openFile(filePaths[0])
	}

	showNotification(message: string) {
		const notification = new Notification({
			body: message,
			silent: true,
		})
		notification.show()
	}

	openAbout() {
		shell.openExternal("https://github.com/nicholaspjm/nts-desktop")
	}

	openMyNTS() {
		shell.openExternal("https://www.nts.live/my-nts/favourites/shows")
	}

	openExplore() {
		shell.openExternal("https://www.nts.live/explore")
	}

	openSchedule() {
		shell.openExternal("https://www.nts.live/schedule")
	}

	/**
	 * Applies a preference change, one at a time.
	 *
	 * Read then write is two steps, and nothing kept two of them from
	 * interleaving. The renderer sends the whole preferences object on every
	 * change and the volume sliders send on every input event, so one drag was
	 * dozens of overlapping read-modify-write cycles against a single file: an
	 * earlier write could land last and leave the volume at a value dragged
	 * through, and two writes overlapping could leave the file unparseable, which
	 * silently reset every setting.
	 *
	 * Chaining onto the previous one keeps them in order. A failure is recorded
	 * rather than thrown, since rejecting would poison every write after it.
	 */
	storePreferences(prefs: Partial<preferences.Preferences>): Promise<void> {
		return this.preferenceWrites(async function () {
			const old = await preferences.read()
			await preferences.write({ ...old, ...prefs })
		})
	}
}

const mac = process.platform === "darwin"

const AT_LOGIN = "--at-login"

// Running from source, this would register the bare Electron program instead.
const canOpenAtLogin = () => app.isPackaged && !process.windowsStore
const opensAtLogin = () =>
	canOpenAtLogin() && app.getLoginItemSettings({ args: [AT_LOGIN] }).openAtLogin
const startedAtLogin = () =>
	process.argv.includes(AT_LOGIN) ||
	(mac && app.isPackaged && app.getLoginItemSettings().wasOpenedAtLogin)

/** A new issue with the parts nobody remembers to include already filled in. */
function reportURL(): string {
	const system = mac ? "macOS" : process.platform === "win32" ? "Windows" : "Linux"
	const body = [
		"**What happened?**",
		"",
		"",
		"**What were you doing just before?**",
		"",
		"",
		"---",
		`${APP_NAME} ${app.getVersion()}, ${system} ${process.getSystemVersion()} (${process.arch})`,
	].join("\n")
	const url = new URL("https://github.com/nicholaspjm/nts-desktop/issues/new")
	url.searchParams.set("body", body)
	return url.toString()
}

function makeAppMenu(): Menu {
	return Menu.buildFromTemplate([
		{ role: "appMenu" },
		{ role: "editMenu" },
		{ role: "viewMenu" },
		{ role: "windowMenu" },
	])
}

// The mini player's size, and the full window's floor. The floor has to be
// lowered before the window can shrink past it, so both live here.
// The original popup's exact dimensions. The layout is a reconstruction of it,
// and the proportions are part of the look: artwork fills the window, so a
// different aspect ratio crops it differently.
// How long a crash counts as "recent", and how many reloads to attempt inside
// that window before concluding the reload is part of the problem.
// The embedded widgets create their media element well after the frame exists,
// so one attempt lands too early.
const FRAME_OUTPUT_TRIES = 6
const FRAME_OUTPUT_DELAY = 1_000

const CRASH_WINDOW = 60_000
const CRASH_LIMIT = 3

const MINI_WIDTH = 360
const MINI_HEIGHT = 270
const MAIN_MIN_WIDTH = 880
const MAIN_MIN_HEIGHT = 560

function makeWindow(): BrowserWindow {
	// A normal application window, not the old 360x270 frameless popup that was
	// pinned to a screen corner and vanished the moment it lost focus.
	const { maximized, ...bounds } = windowState.restore()
	const window = new BrowserWindow({
		width: windowState.WIDTH,
		height: windowState.HEIGHT,
		...bounds,
		minWidth: MAIN_MIN_WIDTH,
		minHeight: MAIN_MIN_HEIGHT,
		show: false,
		// Chromeless. On macOS keep the frame so the traffic lights survive and
		// inset them into our own title bar; elsewhere draw the controls ourselves.
		...(mac
			? {
					titleBarStyle: "hiddenInset" as const,
					trafficLightPosition: { x: 13, y: 10 },
				}
			: { frame: false }),
		resizable: true,
		backgroundColor: "#111111",
		title: APP_NAME,
		icon: nativeImage.createFromPath(path.resolve(__dirname, appIcon)),
		paintWhenInitiallyHidden: true,
		webPreferences: {
			backgroundThrottling: false,
			webSecurity: true,
			nodeIntegration: false,
			contextIsolation: true,
			sandbox: true,
			preload: path.resolve(__dirname, "preload.js"),
		},
	})

	if (maximized) {
		// Maximising also shows the window, so it waits until it is being shown.
		window.once("show", () => window.maximize())
	}

	// Closing the window keeps the app alive in the tray so audio continues.
	window.on("close", function (evt) {
		if (quitting) {
			return
		}
		evt.preventDefault()
		window.hide()
	})

	return window
}

function makeIcon(filename: string): NativeImage {
	const filepath = path.resolve(__dirname, filename)
	const original = nativeImage.createFromPath(filepath)
	const size = original.getSize()
	const ratio = size.width / size.height
	const height = process.platform === "darwin" ? 18 : 16
	const icon = original.resize({
		height,
		width: Math.round(height * ratio * 10) / 10,
	})

	if (process.platform === "darwin") {
		icon.setTemplateImage(true)
		return icon
	}

	// Template images are a macOS concept: the OS recolours them to suit the
	// menubar. Windows does no such thing, so this black-on-transparent logo
	// renders as black on a dark taskbar and is effectively invisible. Invert
	// the colour channels to white, respecting premultiplied alpha so the
	// antialiased edges don't blow out.
	const bitmap = icon.toBitmap()
	for (let i = 0; i < bitmap.length; i += 4) {
		const alpha = bitmap[i + 3]
		bitmap[i] = alpha - bitmap[i]
		bitmap[i + 1] = alpha - bitmap[i + 1]
		bitmap[i + 2] = alpha - bitmap[i + 2]
	}

	return nativeImage.createFromBitmap(bitmap, icon.getSize())
}

function makeTray(): Tray {
	const icon = makeIcon(menubar)
	const tray = new Tray(icon)
	tray.setIgnoreDoubleClickEvents(true)
	tray.setToolTip(APP_NAME)
	return tray
}

async function makeMenu(
	application: NTSApplication,
	playback: MenuItemConstructorOptions[],
): Promise<Menu> {
	const h = await history.read()

	return Menu.buildFromTemplate([
		...playback,
		{
			label: `About ${APP_NAME}`,
			click: () => application.openAbout(),
		},
		{
			label: `Show ${APP_NAME}`,
			click: () => application.open(),
		},
		{ type: "separator" },
		{
			label: "Open Schedule...",
			click: () => application.openSchedule(),
		},
		{
			label: "Open Favourites...",
			click: () => application.openMyNTS(),
		},
		{ type: "separator" },
		{
			label: "Load Archive Show...",
			click: () => application.browse(),
		},
		{
			label: "Recently Listened Archive Shows",
			submenu: [
				// History also records live and mixtape plays now, and those have no
				// page to reopen, so only archive entries belong in this menu.
				...h
					.filter((entry) => entry.kind === "archive" && entry.url)
					.map((entry) => ({
						label: entry.name,
						click: () => void application.openURL(entry.url as string),
					})),
				{
					type: "separator",
				},
				{
					label: "Clear",
					enabled: h.length > 0,
					click: () => application.clearHistory(),
				},
			],
		},
		{ type: "separator" },
		{
			label: `Reload ${APP_NAME}`,
			click: () => application.reload(),
		},
		{ label: `Quit ${APP_NAME}`, role: "quit" },
	])
}
