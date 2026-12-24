import { promises as fs, mkdtempSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { render, screen } from "@testing-library/react"
import { createElement } from "react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

import { Crashed } from "~/client/crashed"
import { empty } from "~/lib/library"
import {
	barText,
	closeApp,
	goTo,
	openApp,
	playShow,
	press,
	pressIn,
	setNetwork,
	wait,
} from "./app"
import {
	LIVE_START,
	channelData,
	heard,
	recording,
	sentTo,
	widget,
	world,
} from "./fakes"

const folder = mkdtempSync(path.join(os.tmpdir(), "nts-library-"))
vi.mock("electron", () => ({ app: { getPath: () => folder } }))

afterEach(() => {
	closeApp()
	vi.restoreAllMocks()
})

const hearing = (part: string) => {
	expect(heard()).toHaveLength(1)
	expect(heard()[0]).toContain(part)
}
const problems = () => sentTo("usage-problem").map(([p]) => p.message)

describe("when the buffered stream is down by itself", () => {
	test("the plain one takes over within a couple of minutes", async () => {
		await openApp()
		world.hlsUp = false
		await press("Play")
		await wait(70)
		hearing("stream-relay-geo.ntslive.net/stream?")
		expect(barText()).toContain("Live")
		expect(problems()).toEqual(["buffered stream silent, trying the plain one"])
	})

	test("it is left alone while it plays, and stopping goes back", async () => {
		await openApp()
		world.hlsUp = false
		await press("Play")
		await wait(70)
		world.hlsUp = true
		await wait(300)
		hearing("ntslive.net/stream?")
		await press("Stop")
		await press("Play")
		await wait(3)
		hearing("nts1/hls.m3u8")
	})

	test("being offline is not a reason to switch", async () => {
		await openApp()
		await press("Play")
		await wait(3)
		await setNetwork(false)
		await wait(200)
		await setNetwork(true)
		await wait(10)
		hearing("nts1/hls.m3u8")
		expect(problems()).toEqual([])
	})

	test("with both down, it goes on trying and recovers", async () => {
		await openApp()
		world.up = false
		await press("Play")
		await wait(400)
		expect(heard()).toEqual([])
		world.up = true
		await wait(70)
		expect(heard()).toHaveLength(1)
	})
})

describe("a recording that never plays", () => {
	for (const kind of ["soundcloud", "mixcloud"] as const) {
		test(`says so and stops on ${kind}`, async () => {
			await openApp()
			world.deadPlayers = true
			await playShow(recording("Gone", kind))
			expect(barText()).toContain("Loading")
			await wait(32)
			expect(document.body.textContent).toContain("That recording would not play")
			expect(barText()).toContain("Paused")
			expect(problems()).toEqual(["recording did not play"])
			expect(sentTo("usage").map(([e]) => e)).toContainEqual({
				kind: "start",
				name: "recording",
				seconds: 30,
				value: "failed",
			})
			// And trying again really does try again.
			world.deadPlayers = false
			await press("Play")
			await wait(3)
			expect(heard()).toHaveLength(1)
		})
	}

	test("a pause is not mistaken for it", async () => {
		await openApp()
		await playShow(recording("Fine"))
		await wait(60)
		await press("Stop")
		await wait(60)
		expect(problems()).toEqual([])
		await press("Play")
		await wait(2)
		expect(widget()?.position).toBeGreaterThan(58)
	})
})

const page = () => document.querySelector("main.content")?.textContent ?? ""
const asked = (part: string) => world.asked.filter((u) => u.endsWith(part)).length
const HOUR = 3_600_000

describe("the schedule", () => {
	test("is caught up after a long sleep, though NTS does not answer at first", async () => {
		await openApp()
		expect(page()).toContain("Morning 1")
		// Asleep for ten hours: the clock moves on and no timer does.
		vi.setSystemTime(LIVE_START + 10 * HOUR)
		world.schedule = () => ({ results: [channelData(3, 10), channelData(4, 10)] })
		world.ntsUp = false
		await wait(35)
		expect(page()).toContain("Morning 1")
		world.ntsUp = true
		await wait(20)
		expect(page()).toContain("Morning 3")
		expect(page()).toContain("Morning 4")
		expect(page()).not.toContain("Morning 1")
	})

	test("moves to the right show by itself when NTS cannot be reached", async () => {
		await openApp()
		world.ntsUp = false
		vi.setSystemTime(LIVE_START + 2 * HOUR)
		await wait(35)
		expect(page()).toContain("Evening 1")
		expect(page()).not.toContain("Morning 1")
	})

	test("an outage is not met with a pile of requests", async () => {
		await openApp({}, {}, {}, () => {
			world.ntsUp = false
		})
		await wait(600)
		expect(asked("/live")).toBeGreaterThan(8)
		expect(asked("/live")).toBeLessThan(16)
		expect(asked("/mixtapes")).toBeLessThan(16)
	})

	test("is asked for once and then left alone while all is well", async () => {
		await openApp()
		await wait(600)
		expect(asked("/live")).toBe(1)
		expect(asked("/mixtapes")).toBe(1)
	})

	for (const [what, missing] of [
		["nothing at all for", undefined],
		["an empty one for", {}],
	] as const) {
		test(`with ${what} one channel, the other still shows`, async () => {
			await openApp({}, {}, {}, () => {
				world.schedule = () => ({ results: [channelData(1), missing] })
			})
			expect(page()).toContain("Morning 1")
			expect(page()).toContain("NTS 2")
			expect(page()).not.toContain("Loading")
			await press("2")
			await wait(3)
			hearing("nts2")
			await goTo("Schedule")
			expect(page()).toContain("Evening 1")
			expect(page()).toContain("No schedule from NTS for this channel")
			// And it turns up once NTS has it.
			world.schedule = null
			await wait(20)
			expect(page()).toContain("Evening 2")
		})
	}

	test("a channel that goes missing keeps what is still true", async () => {
		await openApp()
		world.schedule = () => ({ results: [channelData(1)] })
		await wait(31 * 60)
		expect(page()).toContain("Afternoon & Tea 2")
	})
})

describe("mixtapes", () => {
	test("opened with NTS out of reach, they load once it is back", async () => {
		await openApp({}, {}, {}, () => {
			world.ntsUp = false
		})
		await goTo("Mixtapes")
		expect(page()).toContain("Could not load mixtapes")
		world.ntsUp = true
		await wait(16)
		expect(page()).toContain("Poolside")
	})

	test("opened offline, they load as soon as there is a network", async () => {
		await openApp({}, {}, {}, () => {
			world.up = false
			Object.defineProperty(navigator, "onLine", {
				value: false,
				configurable: true,
			})
		})
		await wait(5)
		await setNetwork(true)
		await wait(1)
		await goTo("Mixtapes")
		expect(page()).toContain("Poolside")
	})
})

describe("the interface failing to draw", () => {
	test("shows a way back, and reports it", async () => {
		vi.spyOn(console, "error").mockImplementation(() => {})
		world.sent = []
		const Broken = () => {
			throw new Error("broken")
		}
		render(createElement(Crashed, null, createElement(Broken)))
		screen.getByRole("button", { name: "Reload" }).click()
		expect(sentTo("reload")).toHaveLength(1)
		expect(problems()).toEqual(["Error: broken"])
	})
})

describe("the library file", () => {
	const file = path.join(folder, "library.json")
	const show = (alias: string) => ({ alias, name: alias, image: "", at: "" })
	const onDisk = async (name = file) => JSON.parse(await fs.readFile(name, "utf-8"))
	const aliases = (lib: { shows: { alias: string }[] }) =>
		lib.shows.map((s) => s.alias)
	/** Makes the library, and nothing else, refuse to open this many times. */
	const lock = (times: number) => {
		const real = fs.readFile
		let left = times
		vi.spyOn(fs, "readFile").mockImplementation((async (name: string, how: any) => {
			if (name === file && left > 0) {
				left -= 1
				throw Object.assign(new Error("busy"), { code: "EBUSY" })
			}
			return real(name, how)
		}) as any)
	}

	// Each test starts the app afresh, with nothing remembered from the last.
	let last: typeof import("~/app/library") | null = null
	const start = async () => {
		last = await import("~/app/library")
		return last
	}
	beforeEach(async () => {
		// Writes happen in turn, so once this one is done so is the backup that
		// the last test may have left running.
		await last?.write(empty())
		vi.resetModules()
		for (const name of await fs.readdir(folder)) {
			await fs.rm(path.join(folder, name), { force: true })
		}
	})
	const put = (...names: string[]) =>
		fs.writeFile(file, JSON.stringify({ ...empty(), shows: names.map(show) }))

	test("a file busy for a moment is waited for", async () => {
		await put("a")
		lock(2)
		expect(aliases(await (await start()).read())).toEqual(["a"])
	})

	test("one that stays busy is never replaced by an empty one", async () => {
		await put("a", "b")
		const library = await start()
		lock(5)
		expect(aliases(await library.read())).toEqual([])
		await library.write({ ...empty(), shows: [show("c")] })
		expect(aliases(await onDisk())).toEqual(["c", "a", "b"])
		await library.write({ ...empty(), shows: [show("d"), show("c")] })
		expect(aliases(await onDisk())).toEqual(["d", "c", "a", "b"])
	})

	test("nor written to while it cannot be opened", async () => {
		await put("a")
		const library = await start()
		lock(10)
		await library.read()
		await library.write({ ...empty(), shows: [show("c")] })
		vi.restoreAllMocks()
		expect(aliases(await onDisk())).toEqual(["a"])
	})

	test("a damaged one is put back from the last good copy", async () => {
		await put("a", "b")
		const library = await start()
		await library.read()
		await library.write({ ...empty(), shows: [show("a"), show("b")] })
		expect(aliases(await onDisk(`${file}.backup`))).toEqual(["a", "b"])

		vi.resetModules()
		await fs.writeFile(file, '{"shows":[{"ali')
		expect(aliases(await (await start()).read())).toEqual(["a", "b"])
	})

	test("the first start has nothing to read, and that is fine", async () => {
		const library = await start()
		expect(await library.read()).toEqual(empty())
		await library.write({ ...empty(), shows: [show("a")] })
		expect(aliases(await onDisk())).toEqual(["a"])
	})
})
