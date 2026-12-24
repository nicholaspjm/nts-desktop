import { createRoot } from "react-dom/client"

import { App } from "~/client/app"
import { Crashed } from "~/client/crashed"
import { electron, isElectron } from "~/client/electron"
import { LibraryProvider } from "~/client/lib/library"
import { type Preferences, PreferencesProvider } from "~/client/lib/preferences"
import { watchForProblems } from "~/client/lib/usage"
import { defaults } from "~/lib/preferences"

function render(preferences: Preferences, library: unknown) {
	const root = document.getElementById("root")
	if (!root) {
		return
	}

	createRoot(root).render(
		<Crashed>
			<PreferencesProvider preferences={preferences}>
				<LibraryProvider library={library}>
					<App />
				</LibraryProvider>
			</PreferencesProvider>
		</Crashed>,
	)
}

if (isElectron) {
	// The main process replies to "init" with the stored preferences, and only
	// then is it safe to mount.
	electron.once("preferences", async function (_: Event, preferences: Preferences) {
		watchForProblems()
		render(preferences, await electron.invoke("library").catch(() => null))
	})
	electron.send("init")
} else {
	// Served straight from Vite for UI work, where there is no main process to
	// answer "init". Mount immediately with defaults instead of hanging forever.
	render(defaults, null)
}
