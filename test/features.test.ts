import { afterEach, describe, expect, test, vi } from "vitest"

import { playbackItems } from "~/app/tray-menu"
import {
	bar,
	barText,
	closeApp,
	goTo,
	key,
	main,
	openApp,
	openShow,
	playShow,
	press,
	pressIn,
	slide,
	wait,
} from "./app"
import { heard, recording, sentTo, widget, world } from "./fakes"

afterEach(closeApp)

const FIRST = recording("First Show")
// What the stand-in for NTS says is like everything else.
const SIMILAR = {
	...recording("Something Similar", "mixcloud"),
	url: "https://www.nts.live/shows/something-similar/episodes/one",
}
const knows = (...shows: ReturnType<typeof recording>[]) => ({
	"show-info": (url: string) => shows.find((s) => s.url === url) ?? null,
})
const uses = () =>
	sentTo("usage")
		.filter(([e]) => e.kind === "use")
		.map(([e]) => e.name)
const saved = () => sentTo("library-save").at(-1)?.[0]
const buttons = (selector: string) =>
	[...document.querySelectorAll(`${selector} button`)].map(
		(b) => b.getAttribute("aria-label") ?? b.textContent,
	)

describe("from the start", () => {
	const REPEAT = {
		...recording("Morning Repeat"),
		url: "https://www.nts.live/shows/show-0/episodes/ep-0",
	}

	test("plays a repeat from the top, in place of the live channel", async () => {
		await openApp({}, {}, knows(REPEAT))
		await press("1")
		await wait(2)
		await pressIn("From the start")
		await wait(3)
		expect(heard()).toHaveLength(1)
		expect(heard()[0]).toContain("morning-repeat")
		expect(widget()?.position).toBeLessThan(10)
		expect(uses()).toContain("play-from-start")
	})

	test("even if it was left half way through before", async () => {
		const place = {
			url: REPEAT.url,
			title: REPEAT.name,
			date: "",
			location: "",
			image: "",
			position: 1200,
			duration: 3600,
			at: "2027-01-01",
		}
		await openApp({}, { places: [place] }, knows(REPEAT))
		await pressIn("From the start")
		await wait(3)
		expect(widget()?.position).toBeLessThan(10)
	})

	test("is not offered for a show with no recording", async () => {
		await openApp()
		expect(buttons("main.content")).toContain("From the start")
		// An hour on, the new show is on air.
		world.replies = {}
		vi.setSystemTime(Date.now() + 40 * 60_000)
		const real = window.fetch
		window.fetch = async () => {
			throw new TypeError("Failed to fetch")
		}
		await wait(1)
		await vi.advanceTimersByTimeAsync(40 * 60_000)
		await wait(1)
		window.fetch = real
		expect(document.querySelector("main.content")?.textContent).toContain(
			"Afternoon & Tea 1",
		)
		expect(buttons("main.content")).not.toContain("From the start")
	})
})

describe("keep going", () => {
	const finish = async () => {
		await slide("Seek", 3598)
		await wait(8)
	}

	test("is off to begin with, and a recording ends quietly", async () => {
		await openApp({}, {}, knows(SIMILAR))
		await playShow(FIRST)
		await finish()
		expect(heard()).toEqual([])
	})

	test("one click turns it on, and something similar follows", async () => {
		await openApp({}, {}, knows(SIMILAR))
		await playShow(FIRST)
		await press("Keep going")
		expect(sentTo("preferences").at(-1)?.[0].keepGoing).toBe(true)
		await finish()
		expect(heard()[0]).toContain("something-similar")
		expect(uses()).toContain("keep-going")
	})

	test("what is lined up comes first", async () => {
		const queued = recording("Queued")
		const { url, name: title } = queued
		await openApp(
			{ keepGoing: true },
			{ queue: [{ url, title, date: "", location: "", image: "" }] },
			knows(SIMILAR, queued),
		)
		await playShow(FIRST)
		await finish()
		expect(heard()[0]).toContain("queued")
	})

	test("nothing is played twice, so it does stop", async () => {
		await openApp({ keepGoing: true }, {}, knows(SIMILAR))
		await playShow(FIRST)
		await finish()
		await finish()
		await wait(5)
		expect(heard()).toEqual([])
		expect(barText()).toContain("Paused")
	})

	test("pressing stop is not an ending", async () => {
		await openApp({ keepGoing: true }, {}, knows(SIMILAR))
		await playShow(FIRST)
		await press("Stop")
		await wait(10)
		expect(heard()).toEqual([])
	})

	test("live radio has no button for it", async () => {
		await openApp()
		await press("1")
		await wait(2)
		expect(buttons(".bar")).not.toContain("Keep going")
	})

	test("it moves past one that will not play, but not past two", async () => {
		const more = ["b", "c", "d"].map((x) => recording(`Dead ${x}`))
		await openApp(
			{},
			{
				queue: more.map(({ url, name }) => ({
					url,
					title: name,
					date: "",
					location: "",
					image: "",
				})),
			},
			knows(...more),
		)
		world.deadPlayers = true
		await playShow(FIRST)
		await wait(120)
		expect(saved().queue).toHaveLength(2)
		expect(barText()).toContain("Paused")
	})
})

describe("from anywhere", () => {
	test("the tray hears what is on", async () => {
		await openApp()
		await press("1")
		await wait(2)
		expect(sentTo("transport").at(-1)?.[0]).toEqual({
			playing: true,
			title: "Morning 1",
			channel: 1,
			saveable: true,
			onAir: ["Morning 1", "Morning 2"],
		})
	})

	test("and can play, change channel and stop", async () => {
		await openApp()
		await main("command", "toggle")
		await wait(2)
		expect(heard()[0]).toContain("nts1")
		await main("command", "channel-2")
		await wait(2)
		expect(heard()[0]).toContain("nts2")
		await main("command", "toggle")
		await wait(1)
		expect(heard()).toEqual([])
	})

	test("the shortcut saves one moment, however long it is held", async () => {
		await openApp()
		await press("1")
		await wait(2)
		for (let i = 0; i < 5; i += 1) {
			await main("command", "save-moment-key")
		}
		expect(saved().moments).toHaveLength(1)
		expect(sentTo("moment-saved")).toEqual([["Morning 1"]])
		await wait(2)
		await key("s")
		expect(saved().moments).toHaveLength(2)
	})

	test("the menu offers what makes sense", () => {
		const ran: string[] = []
		const items = playbackItems(
			{
				playing: true,
				title: "Tea & Toast",
				channel: 2,
				saveable: true,
				onAir: ["Morning", "Tea & Toast"],
			},
			true,
			(command) => ran.push(command),
		)
		expect(items.map((i) => i.label)).toEqual([
			"Tea && Toast",
			"Stop",
			"NTS 1: Morning",
			"NTS 2: Tea && Toast",
			"Save This Moment",
			undefined,
		])
		expect(items.map((i) => i.checked)[3]).toBe(true)
		for (const item of items) {
			;(item.click as (() => void) | undefined)?.()
		}
		expect(ran).toEqual(["toggle", "channel-1", "channel-2", "save-moment"])

		const idle = playbackItems(
			{ playing: false, title: "", channel: null, saveable: false, onAir: ["", ""] },
			false,
			() => {},
		)
		expect(idle.map((i) => i.label)).toEqual([
			"Play",
			"NTS 1",
			"NTS 2",
			"Save This Moment",
			undefined,
		])
		expect(idle[3].enabled).toBe(false)
		expect(idle[3].accelerator).toBeUndefined()
	})

	test("settings has a switch for each", async () => {
		await openApp()
		await goTo("Settings")
		const labels = [...document.querySelectorAll("main.content label")].map(
			(l) => l.textContent,
		)
		expect(labels.some((l) => l?.startsWith("Keep going"))).toBe(true)
		expect(labels.some((l) => l?.startsWith("Save the moment from any app"))).toBe(
			true,
		)
		expect(bar()).toBeTruthy()
	})
})

test("opening a show plays nothing, whatever is switched on", async () => {
	await openApp({ keepGoing: true }, {}, knows(SIMILAR))
	await openShow(FIRST)
	await wait(5)
	expect(heard()).toEqual([])
})
