/**
 * Talks to the embedded SoundCloud and Mixcloud players.
 *
 * Both hosts publish a script for this. Loading those meant running other
 * people's code in the app's own page, and when one failed to load, playing a
 * recording took the whole window down with it. All they do is pass messages to
 * the frame, so that part is done here.
 */

const SOUNDCLOUD = "https://w.soundcloud.com"
const MIXCLOUD = "https://player-widget.mixcloud.com"

type Fn = (value?: any) => void

/** Hears messages from this one frame, and gives back the way to stop. */
function hear(frame: HTMLIFrameElement, origin: string, on: (body: any) => void) {
	function receive(evt: MessageEvent) {
		if (evt.origin !== origin || evt.source !== frame.contentWindow) {
			return
		}
		let body: unknown
		try {
			body = JSON.parse(evt.data)
		} catch {
			return
		}
		if (body && typeof body === "object") {
			on(body)
		}
	}
	window.addEventListener("message", receive)
	return () => window.removeEventListener("message", receive)
}

export type SoundcloudEvent = "ready" | "play" | "pause" | "finish" | "playProgress"

export function soundcloudPlayer(frame: HTMLIFrameElement) {
	const handlers = new Map<string, Fn>()
	const waiting = new Map<string, Fn[]>()
	let started = false

	const send = (method: string, value: unknown = null) =>
		frame.contentWindow?.postMessage(JSON.stringify({ method, value }), SOUNDCLOUD)

	const close = hear(frame, SOUNDCLOUD, function ({ method, value }) {
		if (method === "ready") {
			for (const name of handlers.keys()) {
				if (name !== "ready") {
					send("addEventListener", name)
				}
			}
		}
		// It does not always say that it has started before saying how far it is.
		if (method === "playProgress" && !started) {
			handlers.get("play")?.()
		}
		if (method === "play" || method === "playProgress") {
			started = true
		}
		handlers.get(method)?.(value)

		const answers = waiting.get(method) ?? []
		waiting.delete(method)
		for (const answer of answers) {
			answer(value)
		}
	})

	return {
		/** Has to be called before the player is ready. One handler for each. */
		on(event: SoundcloudEvent, fn: Fn) {
			handlers.set(event, fn)
		},
		getDuration(fn: (ms: number) => void) {
			waiting.set("getDuration", [...(waiting.get("getDuration") ?? []), fn])
			send("getDuration")
		},
		seekTo: (ms: number) => send("seekTo", ms),
		play: () => send("play"),
		pause: () => send("pause"),
		/** From 0 to 100. */
		setVolume: (volume: number) => send("setVolume", volume),
		close,
	}
}

export type SoundcloudPlayer = ReturnType<typeof soundcloudPlayer>

export type MixcloudEvent = "play" | "pause" | "ended" | "progress"

export function mixcloudPlayer(frame: HTMLIFrameElement) {
	const handlers = new Map<string, Fn>()
	const waiting = new Map<number, Fn>()
	let calls = 0
	let isReady: () => void
	const ready = new Promise<void>((resolve) => {
		isReady = resolve
	})

	const send = (message: object) =>
		frame.contentWindow?.postMessage(JSON.stringify(message), MIXCLOUD)

	function call(methodName: string, ...args: unknown[]): Promise<any> {
		calls += 1
		const methodId = calls
		return new Promise(function (resolve) {
			waiting.set(methodId, resolve)
			send({ type: "method", data: { methodId, methodName, args } })
		})
	}

	const close = hear(frame, MIXCLOUD, function ({ mixcloud, type, data }) {
		if (mixcloud !== "playerWidget") {
			return
		}
		if (type === "ready") {
			send({ type: "getApi" })
		} else if (type === "api") {
			isReady()
		} else if (type === "event") {
			handlers.get(data?.eventName)?.(...(data?.args ?? []))
		} else if (type === "methodResponse") {
			waiting.get(data?.methodId)?.(data?.value)
			waiting.delete(data?.methodId)
		}
	})
	// In case it said it was ready before anyone was listening.
	send({ type: "getApi" })

	return {
		ready,
		/** One handler for each. */
		on(event: MixcloudEvent, fn: Fn) {
			handlers.set(event, fn)
		},
		getDuration: (): Promise<number> => call("getDuration"),
		seek: (seconds: number) => call("seek", seconds),
		play: () => call("play"),
		pause: () => call("pause"),
		/** From 0 to 1. */
		setVolume: (volume: number) => call("setVolume", volume),
		close,
	}
}

export type MixcloudPlayer = ReturnType<typeof mixcloudPlayer>
