import { useEffect, useState } from "react"

import { electron } from "../electron"
import { useEvent } from "./use-event"

/**
 * Whether the window is on screen, rather than minimised or in the tray.
 *
 * The page cannot tell by itself. It is told it is visible even when the window
 * is not, which is what keeps the radio from being slowed down in the tray.
 */
export function useShown(): boolean {
	const [shown, setShown] = useState(false)
	useEvent("open", () => setShown(true))
	useEvent("away", () => setShown(false))
	useEffect(function () {
		electron.invoke("is-open").then(
			(open) => open && setShown(true),
			() => {},
		)
	}, [])
	return shown
}
