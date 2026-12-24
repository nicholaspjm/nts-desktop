import { afterEach, describe, expect, test, vi } from "vitest"

const { soundcloudPlayer, mixcloudPlayer } =
	await vi.importActual<typeof import("~/client/lib/embeds")>("~/client/lib/embeds")

const SOUNDCLOUD = "https://w.soundcloud.com"
const MIXCLOUD = "https://player-widget.mixcloud.com"

/** A frame that writes down what it is sent, and can answer. */
function frameAt(origin: string) {
	const frame = document.createElement("iframe")
	document.body.append(frame)
	const inside = frame.contentWindow as Window
	const sent: any[] = []
	inside.postMessage = ((text: string, to: string) => {
		expect(to).toBe(origin)
		sent.push(JSON.parse(text))
	}) as any
	const say = (body: unknown, from = { origin, source: inside as Window | null }) =>
		window.dispatchEvent(
			new MessageEvent("message", {
				data: typeof body === "string" ? body : JSON.stringify(body),
				...from,
			}),
		)
	return { frame, sent, say, inside }
}

afterEach(() => {
	document.body.innerHTML = ""
})

describe("the SoundCloud player", () => {
	test("is asked for events once it is ready, and passes them on", () => {
		const { frame, sent, say } = frameAt(SOUNDCLOUD)
		const player = soundcloudPlayer(frame)
		const got: string[] = []
		player.on("ready", () => got.push("ready"))
		player.on("finish", () => got.push("finish"))
		expect(sent).toEqual([])
		say({ method: "ready" })
		expect(sent).toEqual([{ method: "addEventListener", value: "finish" }])
		say({ method: "finish" })
		expect(got).toEqual(["ready", "finish"])
	})

	test("counts progress as having started", () => {
		const { frame, say } = frameAt(SOUNDCLOUD)
		const player = soundcloudPlayer(frame)
		const got: unknown[] = []
		player.on("play", () => got.push("play"))
		player.on("playProgress", (p) => got.push(p.currentPosition))
		say({ method: "playProgress", value: { currentPosition: 10 } })
		say({ method: "playProgress", value: { currentPosition: 20 } })
		expect(got).toEqual(["play", 10, 20])
	})

	test("answers a question once, and takes orders", () => {
		const { frame, sent, say } = frameAt(SOUNDCLOUD)
		const player = soundcloudPlayer(frame)
		const answer = vi.fn()
		player.getDuration(answer)
		say({ method: "getDuration", value: 5000 })
		say({ method: "getDuration", value: 6000 })
		expect(answer.mock.calls).toEqual([[5000]])
		player.seekTo(1000)
		player.setVolume(50)
		player.play()
		expect(sent.slice(1)).toEqual([
			{ method: "seekTo", value: 1000 },
			{ method: "setVolume", value: 50 },
			{ method: "play", value: null },
		])
	})

	test("ignores everyone else, and everything once closed", () => {
		const { frame, say, inside } = frameAt(SOUNDCLOUD)
		const player = soundcloudPlayer(frame)
		const finish = vi.fn()
		player.on("finish", finish)
		say({ method: "finish" }, { origin: "https://example.com", source: inside })
		say({ method: "finish" }, { origin: SOUNDCLOUD, source: window })
		say("not json")
		player.close()
		say({ method: "finish" })
		expect(finish).not.toHaveBeenCalled()
		frame.remove()
		expect(() => player.pause()).not.toThrow()
	})
})

describe("the Mixcloud player", () => {
	const from = (type: string, data?: object) => ({
		mixcloud: "playerWidget",
		type,
		data,
	})

	test("is ready once it has said what it can do", async () => {
		const { frame, sent, say } = frameAt(MIXCLOUD)
		const player = mixcloudPlayer(frame)
		say(from("ready"))
		expect(sent).toEqual([{ type: "getApi" }, { type: "getApi" }])
		say(from("api", { methods: [], events: [] }))
		await expect(player.ready).resolves.toBeUndefined()
	})

	test("matches each answer to its question", async () => {
		const { frame, sent, say } = frameAt(MIXCLOUD)
		const player = mixcloudPlayer(frame)
		player.play()
		const length = player.getDuration()
		expect(sent.at(-1)).toEqual({
			type: "method",
			data: { methodId: 2, methodName: "getDuration", args: [] },
		})
		say(from("methodResponse", { methodId: 1, value: null }))
		say(from("methodResponse", { methodId: 2, value: 3600 }))
		await expect(length).resolves.toBe(3600)
	})

	test("passes events on", () => {
		const { frame, say } = frameAt(MIXCLOUD)
		const player = mixcloudPlayer(frame)
		const progress = vi.fn()
		player.on("progress", progress)
		say(from("event", { eventName: "progress", args: [12, 3600] }))
		say({ type: "event", data: { eventName: "progress", args: [13] } })
		player.close()
		say(from("event", { eventName: "progress", args: [14] }))
		expect(progress.mock.calls).toEqual([[12, 3600]])
	})
})
