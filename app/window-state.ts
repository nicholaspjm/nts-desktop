import { readFileSync } from "node:fs"
import path from "node:path"
import { type BrowserWindow, app, screen } from "electron"

import { serialise, writeJson } from "./atomic"

type Bounds = { x: number; y: number; width: number; height: number }
type State = Bounds & { maximized?: boolean }

const filename = path.join(app.getPath("userData"), "window.json")
const SETTLE = 500

export const WIDTH = 1100
export const HEIGHT = 720

/** Whether enough of the title bar would be on a screen to take hold of. */
export function reachable(bounds: Bounds, screens: Bounds[]): boolean {
	return screens.some(function (s) {
		const across =
			Math.min(bounds.x + bounds.width, s.x + s.width) - Math.max(bounds.x, s.x)
		return across >= 120 && bounds.y >= s.y - 10 && bounds.y <= s.y + s.height - 40
	})
}

/**
 * The size and position the window had last time.
 *
 * Read before the window is made, so it opens in place instead of jumping. A
 * position on a display that has since been unplugged is dropped, but the size
 * is still used.
 */
export function restore(): Partial<State> {
	try {
		const s = JSON.parse(readFileSync(filename, "utf-8")) as State
		if (![s.x, s.y, s.width, s.height].every(Number.isFinite)) {
			return {}
		}
		const areas = screen.getAllDisplays().map((d) => d.workArea)
		const { width, height, maximized } = s
		return reachable(s, areas) ? s : { width, height, maximized }
	} catch {
		return {}
	}
}

export function remember(window: BrowserWindow, ignore: () => boolean): void {
	// With display scaling, Windows reports a window a few pixels larger than the
	// size it was given. Saved as it comes, that would grow it at every start.
	const given = restore()
	const got = window.getNormalBounds()
	const extra = {
		width: got.width - (given.width ?? WIDTH),
		height: got.height - (given.height ?? HEIGHT),
	}
	const off = (n: number) => (Math.abs(n) <= 20 ? n : 0)

	const queue = serialise()
	let timer: ReturnType<typeof setTimeout> | null = null

	function save() {
		if (timer) {
			clearTimeout(timer)
		}
		timer = setTimeout(function () {
			if (window.isDestroyed() || window.isMinimized() || ignore()) {
				return
			}
			const { x, y, width, height } = window.getNormalBounds()
			const state: State = {
				x,
				y,
				width: width - off(extra.width),
				height: height - off(extra.height),
				maximized: window.isMaximized(),
			}
			void queue(() => writeJson(filename, state))
		}, SETTLE)
	}

	window.on("resize", save)
	window.on("move", save)
	window.on("maximize", save)
	window.on("unmaximize", save)
}
