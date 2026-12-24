import type { MenuItemConstructorOptions } from "electron"

import { type Command, MOMENT_KEY, type Transport } from "~/lib/transport"

// An ampersand in a menu means "underline the next letter".
const label = (text: string) => text.replace(/&/g, "&&")

/** The part of the tray menu that plays things. */
export function playbackItems(
	now: Transport,
	momentKey: boolean,
	run: (command: Command) => void,
): MenuItemConstructorOptions[] {
	return [
		...(now.playing ? [{ label: label(now.title), enabled: false }] : []),
		{ label: now.playing ? "Stop" : "Play", click: () => run("toggle") },
		...([1, 2] as const).map(function (id): MenuItemConstructorOptions {
			const show = now.onAir[id - 1]
			return {
				label: label(show ? `NTS ${id}: ${show}` : `NTS ${id}`),
				type: "checkbox",
				checked: now.channel === id,
				click: () => run(`channel-${id}`),
			}
		}),
		{
			label: "Save This Moment",
			enabled: now.saveable,
			// Only shown here. Pressing it is handled by app/application.ts.
			...(momentKey ? { accelerator: MOMENT_KEY, registerAccelerator: false } : {}),
			click: () => run("save-moment"),
		},
		{ type: "separator" },
	]
}
