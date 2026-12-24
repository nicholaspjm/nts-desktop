import { promises as fs } from "node:fs"
import path from "node:path"
import { afterAll, describe, expect, test, vi } from "vitest"

const { folder } = vi.hoisted(() => ({
	folder: `${process.env.TEMP ?? "/tmp"}/nts-test-${process.pid}`,
}))
vi.mock("electron", () => ({
	app: { getPath: () => folder, getVersion: () => "0.0.0" },
	net: {},
}))

import { serialise, writeJson } from "~/app/atomic"
import * as history from "~/app/history"
import * as preferences from "~/app/preferences"
import { type ChannelInfo, live } from "~/client/lib/live"
import { type Action, type Playback, initial, reduce } from "~/client/lib/playback"
import { sortResults } from "~/client/lib/search"
import { artwork } from "~/lib/media"
import { tags } from "~/lib/tags"
import { decodeEntities } from "~/lib/text"
import { LIVE_START, recording } from "./fakes"

afterAll(() => fs.rm(folder, { recursive: true, force: true }))

const run = (...actions: Action[]): Playback => actions.reduce(reduce, initial)
const show = recording("One")

describe("playback rules", () => {
	test("a late report from a stopped player is not believed", () => {
		const state = run(
			{ type: "play-recording", show },
			{ type: "recording-started" },
			{ type: "stop" },
			{ type: "recording-progress", position: 5 },
			{ type: "recording-started" },
		)
		expect(state.recording?.audible).toBe(false)
		expect(state.recording?.position).toBe(5)
	})

	test("nor is one from a recording that live radio has replaced", () => {
		const state = run(
			{ type: "play-recording", show },
			{ type: "play-stream", source: { kind: "channel", id: 1 } },
			{ type: "recording-progress", position: 5 },
			{ type: "recording-ended" },
		)
		expect(state.recording?.audible).toBe(false)
		expect(state.current).toEqual({ kind: "channel", id: 1 })
		expect(state.wanted).toBe(true)
	})

	test("going back to a recording keeps its place and length", () => {
		const state = run(
			{ type: "play-recording", show },
			{ type: "recording-length", duration: 3600 },
			{ type: "recording-progress", position: 900 },
			{ type: "play-stream", source: { kind: "channel", id: 1 } },
			{ type: "play-recording", show },
		)
		expect(state.recording).toMatchObject({ position: 900, duration: 3600 })
	})

	test("asking for the same second twice is two seeks", () => {
		const once = run({ type: "play-recording", show }, { type: "seek", to: 60 })
		const twice = reduce(once, { type: "seek", to: 60 })
		expect(twice.recording?.seek?.id).not.toBe(once.recording?.seek?.id)
	})

	test("a repeated report changes nothing, so nothing redraws", () => {
		const state = run(
			{ type: "play-recording", show },
			{ type: "recording-progress", position: 5 },
		)
		expect(reduce(state, { type: "recording-progress", position: 5.2 })).toBe(state)
		expect(reduce(state, { type: "stream-status", status: "idle" })).toBe(state)
	})
})

describe("what NTS sends", () => {
	test("coded characters in titles are decoded", () => {
		expect(decodeEntities("Rich &amp; Johnny&#039;s &lt;3")).toBe(
			"Rich & Johnny's <3",
		)
		expect(decodeEntities("AT&T &nope; &#0;")).toBe("AT&T &nope; &#0;")
	})

	test("the schedule reads, including slots with no details", async () => {
		vi.setSystemTime(LIVE_START)
		const channel1 = (await live({})).channel1 as ChannelInfo
		expect(channel1.schedule.map((s) => s.name)).toEqual([
			"Morning 1",
			"Afternoon & Tea 1",
			"Evening 1",
		])
		expect(channel1.schedule[2].url).toBe(
			"https://www.nts.live/shows/show-2/episodes/ep-2",
		)
		vi.useRealTimers()
	})

	test("artwork is pinned to one host and resized", () => {
		expect(
			artwork("https://media2.ntslive.co.uk/resize/1600x1600/a.jpeg", 400),
		).toBe("https://media.ntslive.co.uk/resize/400x400/a.jpeg")
		expect(artwork("https://example.com/a.jpg", 400)).toBe(
			"https://example.com/a.jpg",
		)
		expect(artwork(undefined)).toBe("")
	})

	test("both spellings of a tag come out the same", () => {
		expect(
			tags([
				{ id: "genres-jazz", value: "Jazz" },
				{ id: "jazz", name: "Jazz" },
				{ id: "x" },
			]),
		).toEqual([
			{ id: "jazz", name: "Jazz" },
			{ id: "jazz", name: "Jazz" },
		])
	})

	test("results sort by date", () => {
		const made = ["1 Jan 2020", "1 Jan 2026", "1 Jan 2023"].map((date) => ({
			title: date,
			url: "",
			date,
			location: "",
			image: "",
			genres: [],
			moods: [],
		}))
		expect(sortResults(made, "newest").map((r) => r.date)).toEqual([
			"1 Jan 2026",
			"1 Jan 2023",
			"1 Jan 2020",
		])
	})
})

describe("files on disk", () => {
	test("history keeps every show played in quick succession", async () => {
		await fs.mkdir(folder, { recursive: true })
		await Promise.all(
			["A", "B", "C", "D"].map((name) => history.add({ name, kind: "archive" })),
		)
		expect((await history.read()).map((e) => e.name)).toEqual(["D", "C", "B", "A"])
		expect(await history.add({ name: "D", kind: "archive" })).toBe(false)
		await history.clear()
		expect(await history.read()).toEqual([])
	})

	test("preferences from an older version gain the newer settings", async () => {
		await fs.mkdir(folder, { recursive: true })
		await writeJson(path.join(folder, "preferences.json"), { volume: 0.3 })
		expect(await preferences.read()).toMatchObject({
			volume: 0.3,
			liveDelivery: "hls",
		})
	})

	test("one failed write does not block the next", async () => {
		const failures: unknown[] = []
		const queue = serialise((err) => failures.push(err))
		const done: number[] = []
		await Promise.all([
			queue(async () => {
				throw new Error("disk full")
			}),
			queue(async () => {
				done.push(1)
			}),
		])
		expect(failures).toHaveLength(1)
		expect(done).toEqual([1])
	})
})
