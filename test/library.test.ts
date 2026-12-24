import { afterEach, describe, expect, test } from "vitest"

import { act } from "@testing-library/react"
import {
	clean,
	empty,
	moveInQueue,
	placeIn,
	rememberPlace,
	rememberSearch,
} from "~/lib/library"
import {
	bar,
	barText,
	click,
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

const page = () => document.querySelector("main")?.textContent ?? ""
const saved = () => sentTo("library-save").at(-1)?.[0]
const hearing = (part: string) => {
	expect(heard()).toHaveLength(1)
	expect(heard()[0]).toContain(part)
}
const episode = (show: ReturnType<typeof recording>) => ({
	url: show.url,
	title: show.name,
	date: "01 Dec 2026",
	location: "Berlin",
	image: "",
})
const FIRST = recording("First Show")
const SECOND = recording("Second Show", "mixcloud")
const THIRD = recording("Third Show")
/** The main process answering a request for a show's details. */
const knows = (...shows: ReturnType<typeof recording>[]) => ({
	"show-info": (url: string) => shows.find((s) => s.url === url) ?? null,
})

async function type(label: string, value: string) {
	const input = document.querySelector<HTMLInputElement>(`[aria-label="${label}"]`)
	if (!input) {
		throw new Error(`no ${label} box`)
	}
	const { fireEvent } = await import("@testing-library/react")
	await act(async () => {
		fireEvent.change(input, { target: { value } })
	})
}

describe("carrying on with a recording", () => {
	const place = (position: number) => ({
		places: [{ ...episode(FIRST), position, duration: 3600, at: "2027-01-01" }],
	})

	for (const show of [FIRST, recording("First Show", "mixcloud")]) {
		test(`it starts where it was left on ${show.source?.source}`, async () => {
			await openApp({}, place(1200))
			await openShow(show)
			expect(page()).toContain("Play from 20:00")
			await pressIn("Play from 20:00")
			await wait(3)
			expect(widget()?.position).toBeGreaterThan(1199)
			expect(widget()?.seeks).toEqual([1200])
			expect(widget()?.volume).toBeCloseTo(80)
			expect(barText()).toContain("20:0")
		})
	}

	test("or from the top if asked", async () => {
		await openApp({}, place(1200))
		await openShow(FIRST)
		await pressIn("Start over")
		await wait(3)
		expect(widget()?.position).toBeLessThan(10)
	})

	test("the front page offers it, and plays it in one click", async () => {
		await openApp({}, place(600), knows(FIRST))
		expect(page()).toContain("Carry on listening")
		expect(page()).toContain("50:00 left")
		await pressIn("Carry on with First Show")
		await wait(3)
		expect(widget()?.position).toBeGreaterThan(599)
	})

	test("the place is kept while playing, on pausing, and dropped at the end", async () => {
		await openApp()
		await playShow(FIRST)
		await slide("Seek", 1000)
		await wait(20)
		expect(saved().places[0].position).toBeGreaterThan(1000)
		await press("Stop")
		await wait(1)
		const at = saved().places[0].position
		expect(at).toBeGreaterThan(1015)
		await press("Play")
		await slide("Seek", 3598)
		await wait(6)
		expect(saved().places).toEqual([])
	})

	test("switching shows keeps each one's own place", async () => {
		await openApp()
		await playShow(FIRST)
		await slide("Seek", 1000)
		await wait(3)
		await openShow(SECOND)
		await pressIn("Play")
		await wait(3)
		await slide("Seek", 2000)
		await wait(3)
		await press("1")
		await wait(1)
		const places = saved().places
		expect(places).toHaveLength(2)
		const of = (name: string) =>
			places.find((p: { title: string }) => p.title === name).position
		expect(Math.round(of("First Show") / 100)).toBe(10)
		expect(Math.round(of("Second Show") / 100)).toBe(20)
	})
})

describe("up next", () => {
	const queue = [episode(SECOND), episode(THIRD)]

	test("plays the next when one finishes, and takes it off the list", async () => {
		await openApp({}, { queue }, knows(SECOND, THIRD))
		await playShow(FIRST)
		await slide("Seek", 3598)
		await wait(8)
		hearing("second-show")
		expect(saved().queue.map((e: { title: string }) => e.title)).toEqual([
			"Third Show",
		])
	})

	test("choosing something else in between wins", async () => {
		await openApp(
			{},
			{ queue },
			{ "show-info": () => new Promise((r) => setTimeout(() => r(SECOND), 3000)) },
		)
		await playShow(FIRST)
		await slide("Seek", 3599)
		await wait(2)
		await press("1")
		await wait(8)
		hearing("nts1")
	})

	test("a show with no recording is skipped", async () => {
		await openApp({}, { queue }, knows(recording("Second Show", null), THIRD))
		await goTo("Library")
		await pressIn("Up next")
		await pressIn("Play now")
		await wait(3)
		hearing("third-show")
	})

	test("playing one by hand takes it off the list", async () => {
		await openApp({}, { queue }, knows(SECOND, THIRD))
		await openShow(THIRD)
		await pressIn("Play")
		await wait(2)
		expect(saved().queue).toHaveLength(1)
		expect(saved().queue[0].title).toBe("Second Show")
	})

	test("being offline leaves the list alone", async () => {
		await openApp({}, { queue })
		await press("Play the next in the queue")
		await wait(3)
		expect(heard()).toEqual([])
		expect(sentTo("library-save")).toEqual([])
	})

	test("the sleep timer survives moving on, and stops the second", async () => {
		await openApp({}, { queue }, knows(SECOND, THIRD))
		await playShow(FIRST)
		await press(/sleep/i)
		await press(/15 min/)
		await slide("Seek", 3590)
		await wait(20)
		hearing("second-show")
		await wait(15 * 60)
		expect(heard()).toEqual([])
	})

	test("live radio ending a recording does not start the queue", async () => {
		await openApp({}, { queue }, knows(SECOND, THIRD))
		await playShow(FIRST)
		await press("2")
		await wait(5)
		hearing("nts2")
	})
})

describe("moments", () => {
	test("S keeps the show and how far in it was", async () => {
		await openApp()
		await press("1")
		await wait(2)
		await key("s")
		const [moment] = saved().moments
		expect(moment).toMatchObject({ title: "Morning 1", from: "NTS 1", live: true })
		// Half way through an hour long show, less the minute it runs behind.
		expect(moment.position).toBeGreaterThan(28 * 60)
		expect(moment.position).toBeLessThan(30 * 60)
		await goTo("Library")
		await pressIn("Moments")
		expect(page()).toContain("Morning 1")
		expect(page()).toContain("NTS 1, about 29:")
	})

	test("nothing is saved when nothing is on", async () => {
		await openApp()
		await key("s")
		expect(sentTo("library-save")).toEqual([])
	})

	test("going to one plays from just before it", async () => {
		const moments = [
			{
				id: "1",
				at: "2027-01-01T10:00:00Z",
				title: FIRST.name,
				from: "NTS 1",
				image: "",
				url: FIRST.url,
				position: 900,
				live: true,
			},
		]
		await openApp({}, { moments }, knows(FIRST))
		await goTo("Library")
		await pressIn("Moments")
		await pressIn(/Go to this moment/)
		await wait(3)
		expect(widget()?.seeks).toEqual([880])
	})
})

describe("following and favourites", () => {
	const follow = (alias: string) => ({
		shows: [{ alias, name: alias, image: "", at: "2027-01-01" }],
	})

	test("a followed show coming on air is announced once", async () => {
		await openApp({}, follow("show-1"), { "is-open": () => true })
		await wait(3)
		expect(sentTo("follow-alert")).toEqual([])
		// The next show starts half an hour after the app opens.
		await wait(35 * 60)
		expect(sentTo("follow-alert").map(([a]) => a.channel)).toEqual([1, 2])
	})

	test("not when switched off", async () => {
		await openApp({ followAlerts: false }, follow("show-1"))
		await wait(35 * 60)
		expect(sentTo("follow-alert")).toEqual([])
	})

	test("one already on is announced if the app opened out of sight", async () => {
		await openApp({}, follow("show-0"), { "is-open": () => false })
		await wait(3)
		expect(sentTo("follow-alert")).toHaveLength(2)
	})

	test("clicking the announcement plays that channel", async () => {
		await openApp()
		await main("play-channel", 2)
		await wait(2)
		hearing("nts2")
	})

	test("the front page shows new episodes from followed shows", async () => {
		await openApp({}, follow("night-owl"))
		await wait(2)
		expect(page()).toContain("New from shows you follow")
		expect(page()).toContain("night-owl 0")
	})

	test("saving from a tile, and finding it again", async () => {
		await openApp()
		await goTo("Explore")
		await wait(1)
		await pressIn("Save Explored 3")
		expect(saved().episodes[0].title).toBe("Explored 3")
		await goTo("Library")
		expect(page()).toContain("Explored 3")
		await pressIn("Save Explored 3")
		expect(saved().episodes).toEqual([])
	})
})

describe("getting around", () => {
	test("a show's page lists every episode, a page at a time", async () => {
		await openApp()
		await pressIn("All episodes")
		await wait(1)
		expect(page()).toContain("The show-0 Show")
		expect(page()).toContain("30 episodes")
		expect(page()).toContain("show-0 11")
		expect(page()).not.toContain("show-0 12")
		await pressIn("Load more")
		await wait(1)
		expect(page()).toContain("show-0 23")
		await pressIn("Follow")
		expect(saved().shows[0].alias).toBe("show-0")
	})

	test("going back keeps what was loaded and asks NTS nothing", async () => {
		await openApp()
		await pressIn("All episodes")
		await wait(1)
		await pressIn("Load more")
		await wait(1)
		await openShow(FIRST)
		await wait(1)
		const asked = world.asked.length
		await pressIn(/All episodes$/)
		expect(page()).toContain("show-0 23")
		await wait(1)
		expect(world.asked.length).toBe(asked)
	})

	test("similar shows are offered, and lead back the way they came", async () => {
		await openApp()
		await openShow(FIRST)
		await wait(1)
		expect(page()).toContain("More like this")
		expect(page()).not.toContain("Not a show")
		await openShow(SECOND)
		expect(page()).toContain("Second Show")
		await pressIn(/Previous show/)
		expect(page()).toContain("First Show")
		await pressIn(/Live/)
		expect(page()).toContain("Live now")
	})

	test("a tag opens Explore filtered to it, with a way back", async () => {
		await openApp()
		await pressIn("Ambient")
		await wait(1)
		expect(world.asked.at(-1)).toContain("ambient")
		expect(page()).toContain("Explored 0")
		await pressIn(/← Live/)
		expect(page()).toContain("Live now")
	})

	test("the collections open", async () => {
		await openApp()
		await goTo("Explore")
		await pressIn("NTS picks")
		await wait(1)
		expect(page()).toContain("Picked 0")
		await pressIn("Recently added")
		await wait(1)
		expect(page()).toContain("Added 0")
		expect(page()).not.toContain("Picked")
	})

	test("search loads more and remembers what was looked for", async () => {
		await openApp()
		await goTo("Search")
		await type("Search", "ambient")
		await wait(1)
		expect(page()).toContain("Found 23")
		expect(page()).not.toContain("Found 24")
		await pressIn("Load more")
		await wait(1)
		expect(page()).toContain("Found 39")
		await pressIn(/^Found 3/)
		expect(saved().searches).toEqual(["ambient"])
		await type("Search", "")
		await wait(1)
		expect(page()).not.toContain("Found")
		await pressIn("ambient")
		await wait(1)
		expect(page()).toContain("Found 0")
	})

	test("a show that will not load says so and can be tried again", async () => {
		await openApp()
		await main("opening-show", FIRST.url)
		await main("open-show-failed", FIRST.url)
		expect(page()).toContain("could not be loaded")
		await pressIn("Try again")
		expect(sentTo("open-url").at(-1)).toEqual([FIRST.url])
	})
})

describe("media keys and the system's own controls", () => {
	const keys = () => (navigator.mediaSession as any).actions
	const press = (action: string, details = {}) =>
		act(async () => keys()[action](details))

	test("next and previous skip half a minute in a recording", async () => {
		await openApp()
		await playShow(FIRST)
		await slide("Seek", 600)
		await wait(1)
		await press("nexttrack")
		await wait(1)
		expect(widget()?.seeks.at(-1)).toBeGreaterThan(628)
		await press("previoustrack")
		await wait(1)
		expect(widget()?.seeks.at(-1)).toBeLessThan(606)
	})

	test("keys that reach the embedded player are passed on, and only from it", async () => {
		await openApp()
		await playShow(FIRST)
		await slide("Seek", 600)
		await wait(1)
		const send = (origin: string, action: string) =>
			act(async () => {
				window.dispatchEvent(
					new MessageEvent("message", {
						origin,
						data: { nts: "media-key", action },
					}),
				)
			})
		await send("https://example.com", "pause")
		await wait(1)
		hearing("first-show")
		await send("https://w.soundcloud.com", "nexttrack")
		await wait(1)
		expect(widget()?.seeks.at(-1)).toBeGreaterThan(628)
		await send("https://w.soundcloud.com", "pause")
		await wait(1)
		expect(heard()).toEqual([])
		await send("https://w.soundcloud.com", "play")
		await wait(1)
		hearing("first-show")
	})

	test("live radio has nothing to skip", async () => {
		await openApp()
		await click(bar().querySelector(".chip") as HTMLElement)
		await wait(2)
		expect(keys().nexttrack ?? null).toBeNull()
		expect(navigator.mediaSession.metadata).toMatchObject({ title: "Morning 1" })
	})
})

describe("opening", () => {
	test("plays the last channel if asked to", async () => {
		await openApp({ playOnOpen: true, lastChannel: 2 })
		await wait(2)
		hearing("nts2")
	})

	test("asks about usage only where there is somewhere to send it", async () => {
		await openApp()
		expect(page()).not.toContain("Share it")
		closeApp()
		await openApp({}, {}, { "usage-available": () => true, "is-open": () => true })
		expect(page()).toContain("Share it")
		expect(sentTo("preferences").at(-1)?.[0].noticeSeen).toBe(true)
		await pressIn("No thanks")
		expect(page()).not.toContain("Share it")
		expect(sentTo("preferences").at(-1)?.[0].usage).toBe("no")
	})
})

describe("the library file", () => {
	test("anything broken in it is dropped, and the rest kept", () => {
		const lib = clean({
			episodes: [{ url: "a", title: "A" }, null, { title: "no address" }],
			places: [{ url: "a", position: 5 }],
			searches: ["one", 2],
			shows: "nonsense",
		})
		expect(lib.episodes).toHaveLength(1)
		expect(lib.places).toEqual([])
		expect(lib.searches).toEqual(["one"])
		expect(lib.shows).toEqual([])
		expect(clean(null)).toEqual(empty())
	})

	test("only places worth going back to are kept", () => {
		const at = (position: number) =>
			placeIn(rememberPlace(empty(), episode(FIRST), position, 3600), FIRST.url)
		expect(at(10)).toBe(0)
		expect(at(3590)).toBe(0)
		expect(at(1000)).toBe(1000)
	})

	test("the queue reorders, and searches do not repeat", () => {
		const lib = { ...empty(), queue: [episode(FIRST), episode(SECOND)] }
		expect(moveInQueue(lib, SECOND.url, -1).queue[0].title).toBe("Second Show")
		expect(moveInQueue(lib, FIRST.url, -1)).toBe(lib)
		let s = empty()
		for (const q of ["jazz", "dub", "Jazz", "x"]) {
			s = rememberSearch(s, q)
		}
		expect(s.searches).toEqual(["Jazz", "dub"])
	})
})
