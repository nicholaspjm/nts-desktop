import { afterEach, beforeEach, describe, expect, test } from "vitest"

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
	setNetwork,
	slide,
	wait,
} from "./app"
import { element, heard, recording, sentTo, widget, world } from "./fakes"

const NTS1 = "https://streams.radiomast.io/nts1/hls.m3u8"
const NTS2 = "https://streams.radiomast.io/nts2/hls.m3u8"
const DIRECT1 = "https://stream-relay-geo.ntslive.net/stream?client=NTSWebApp"

const silent = () => expect(heard()).toEqual([])
const hearing = (part: string) => {
	expect(heard()).toHaveLength(1)
	expect(heard()[0]).toContain(part)
}
const history = () => sentTo("history-add").map(([entry]) => entry.name)

afterEach(closeApp)

describe("live radio", () => {
	beforeEach(() => openApp())

	test("is silent until asked", async () => {
		await wait(3)
		silent()
		expect(barText()).toContain("Nothing playing")
	})

	test("play starts channel 1, and stop stops it", async () => {
		await press("Play")
		expect(barText()).toContain("Connecting")
		await wait(2)
		hearing(NTS1)
		expect(barText()).toContain("Morning 1")
		await press("Stop")
		await wait(1)
		silent()
	})

	test("changing channel hands over cleanly", async () => {
		await press("1")
		await wait(2)
		await press("2")
		await wait(2)
		hearing(NTS2)
		expect(barText()).toContain("Morning 2")
	})

	test("stop then play goes back to the same channel", async () => {
		await press("2")
		await wait(2)
		await press("Stop")
		await wait(1)
		await press("Play")
		await wait(2)
		hearing(NTS2)
	})

	test("the number keys and space work", async () => {
		await key("2")
		await wait(2)
		hearing(NTS2)
		await key(" ")
		await wait(1)
		silent()
		await key("1", { ctrlKey: true })
		await wait(2)
		silent()
	})

	test("has no scrub bar", async () => {
		await press("Play")
		await wait(2)
		expect(bar().querySelector('[aria-label="Seek"]')).toBeNull()
	})

	test("tells the main process what the tray should show", async () => {
		await press("2")
		await wait(1)
		expect(sentTo("playing").at(-1)).toEqual([2])
		await press("Stop")
		await wait(1)
		expect(sentTo("playing").at(-1)).toEqual([null])
	})

	test("the stream's title follows the show", async () => {
		await press("Play")
		await wait(2)
		expect(document.title).toBe("NTS 1 - Morning 1")
	})
})

describe("dropped connections", () => {
	test("a short drop is never heard", async () => {
		await openApp()
		await press("Play")
		await wait(5)
		const before = element()?.time ?? 0
		await setNetwork(false)
		await wait(10)
		hearing(NTS1)
		await setNetwork(true)
		await wait(10)
		hearing(NTS1)
		expect((element()?.time ?? 0) - before).toBeGreaterThan(19)
		expect(world.hls).toHaveLength(1)
	})

	test("a long one recovers without being asked", async () => {
		await openApp()
		await press("Play")
		await wait(5)
		await setNetwork(false)
		await wait(120)
		silent()
		expect(barText()).toContain("Reconnecting")
		await setNetwork(true)
		await wait(10)
		hearing(NTS1)
		expect(barText()).toContain("Live")
	})

	test("the plain stream recovers too", async () => {
		await openApp({ liveDelivery: "direct" })
		await press("Play")
		await wait(3)
		hearing(DIRECT1)
		await setNetwork(false)
		await wait(30)
		silent()
		await setNetwork(true)
		await wait(10)
		hearing(DIRECT1)
	})

	test("a server that is down for minutes is still tried", async () => {
		await openApp({ liveDelivery: "direct" })
		world.up = false
		await press("Play")
		await wait(180)
		expect(barText()).toContain("Stream unavailable")
		world.up = true
		await wait(40)
		hearing(DIRECT1)
	})

	test("stopping during a drop stays stopped", async () => {
		await openApp()
		await press("Play")
		await wait(5)
		await setNetwork(false)
		await wait(80)
		await press("Stop")
		await setNetwork(true)
		await wait(30)
		silent()
	})
})

describe("mixtapes", () => {
	beforeEach(() => openApp())

	test("play with one click and stop with another", async () => {
		await goTo("Mixtapes")
		await pressIn("Play Poolside")
		await wait(2)
		hearing("mixtape0")
		expect(barText()).toContain("Poolside")
		await pressIn("Stop Poolside")
		await wait(1)
		silent()
	})

	test("take over from a live channel", async () => {
		await press("1")
		await wait(2)
		await goTo("Mixtapes")
		await pressIn("Play Slow Focus")
		await wait(2)
		hearing("mixtape1")
	})
})

for (const kind of ["soundcloud", "mixcloud"] as const) {
	describe(`recordings on ${kind}`, () => {
		const first = recording("First Show", kind)
		const second = recording("Second Show", kind)
		beforeEach(() => openApp())

		test("opening a page plays nothing", async () => {
			await openShow(first)
			await wait(3)
			silent()
			expect(history()).toEqual([])
		})

		test("play says it is loading, then playing", async () => {
			await openShow(first)
			await pressIn("Play")
			expect(barText()).toContain("Loading")
			await wait(2)
			hearing("first-show")
			expect(barText()).toContain("Playing")
			expect(history()).toEqual(["First Show"])
		})

		test("pausing keeps the place", async () => {
			await playShow(first)
			await wait(10)
			await press("Stop")
			await wait(2)
			silent()
			expect(barText()).toContain("Paused")
			expect(barText()).toContain("First Show")
			const place = widget()?.position ?? 0
			expect(place).toBeGreaterThan(9)
			await press("Play")
			await wait(2)
			hearing("first-show")
			expect(widget()?.position).toBeGreaterThan(place)
		})

		test("a drag along the bar makes one jump", async () => {
			await playShow(first)
			for (const to of [100, 500, 1200, 2400]) {
				await slide("Seek", to)
			}
			await wait(2)
			expect(widget()?.seeks).toEqual([2400])
			expect(widget()?.position).toBeGreaterThan(2400)
			expect(barText()).toContain("40:0")
		})

		test("reading another show does not interrupt this one", async () => {
			await playShow(first)
			await openShow(second)
			await wait(2)
			hearing("first-show")
			expect(barText()).toContain("First Show")
		})

		test("a second show replaces the first and starts at the top", async () => {
			await playShow(first)
			await slide("Seek", 2400)
			await wait(1)
			await playShow(second)
			await wait(1)
			hearing("second-show")
			expect(widget()?.position).toBeLessThan(10)
			expect(widget()?.seeks).toEqual([])
			expect(history()).toEqual(["First Show", "Second Show"])
		})

		test("finishing stops, and it can be played again", async () => {
			await playShow(first)
			const player = widget()
			if (player) {
				player.position = 3598
			}
			await wait(4)
			silent()
			expect(barText()).not.toContain("Playing")
			await press("Play")
			await wait(4)
			hearing("first-show")
		})

		test("live radio takes over, and back again", async () => {
			await playShow(first)
			await press("1")
			await wait(2)
			hearing(NTS1)
			expect(bar().querySelector('[aria-label="Seek"]')).toBeNull()
			await goTo("Archive")
			await pressIn("Play")
			await wait(2)
			hearing("first-show")
			expect(widget()?.position).toBeGreaterThan(2)
			expect(bar().querySelector('[aria-label="Seek"]')).not.toBeNull()
			expect(document.title).toBe("NTS - First Show")
		})

		test("volume and mute reach the player", async () => {
			await playShow(first)
			expect(widget()?.volume).toBeCloseTo(80)
			await slide("Volume", 0.5)
			expect(widget()?.volume).toBeCloseTo(50)
			await press("Mute")
			expect(widget()?.volume).toBe(0)
			await press("Unmute")
			expect(widget()?.volume).toBeCloseTo(50)
		})

		test("the sleep timer fades it out and stops it", async () => {
			await playShow(first)
			await press("Sleep timer")
			await press(/15 min/)
			await wait(15 * 60 - 10)
			expect(widget()?.volume).toBeLessThan(80)
			hearing("first-show")
			await wait(12)
			silent()
			expect(widget()?.volume ?? 80).toBeCloseTo(80)
		})
	})
}

describe("shows that cannot be played", () => {
	beforeEach(() => openApp())

	test("say so when there is no recording yet", async () => {
		await openShow(recording("Too New", null))
		expect(document.body.textContent).toContain("no recording of this one yet")
		await expect(pressIn("Play")).rejects.toThrow("no button")
	})

	test("backing out while one loads is respected", async () => {
		await goTo("Search")
		await main("opening-show", "https://www.nts.live/shows/x/episodes/x")
		expect(document.body.textContent).toContain("Loading show")
		await pressIn(/Search/)
		await main("open-show", recording("Late Show"))
		expect(document.body.textContent).not.toContain("Late Show")
	})
})

describe("volume", () => {
	beforeEach(() => openApp())

	test("mute, keys and slider reach the stream", async () => {
		await press("Play")
		await wait(2)
		expect(element()?.el.volume).toBeCloseTo(0.8)
		await key("m")
		expect(element()?.el.volume).toBe(0)
		await key("m")
		await key("-")
		expect(element()?.el.volume).toBeCloseTo(0.7)
		await slide("Volume", 0.25)
		expect(element()?.el.volume).toBeCloseTo(0.25)
	})
})

describe("history", () => {
	test("notes a channel once it is on", async () => {
		await openApp()
		await press("2")
		await wait(2)
		expect(history()).toContain("Morning 2")
	})
})
