/**
 * Stand-ins for everything outside the interface: the main process, the audio
 * element, hls.js, the two embedded players and the NTS API.
 *
 * They behave like the real ones where it matters. A stream only sounds while it
 * has something to play, a player takes a moment to start, and a dropped network
 * drains the buffer before it is heard. So a test can say what a listener does
 * and then ask what they would hear.
 */

type Handler = (...args: any[]) => void

export const LIVE_START = new Date("2027-01-14T12:00:00Z").getTime()

// How much HLS holds ahead, and how much a plain connection does.
const HLS_BUFFER = 60
const DIRECT_BUFFER = 2
const TICK = 250

export const world = {
	// Whether the network can be reached.
	up: true,
	// Every address fetched.
	asked: [] as string[],
	sent: [] as { name: string; args: any[] }[],
	listeners: new Map<string, Set<Handler>>(),
	replies: {} as Record<string, (...args: any[]) => any>,
	// The buffered stream's own address, which can be down by itself.
	hlsUp: true,
	// NTS's own site, which the streams do not come from.
	ntsUp: true,
	// The schedule NTS sends, for a test that needs another one.
	schedule: null as (() => object) | null,
	// Players that load but never play, as for a deleted recording.
	deadPlayers: false,
	hls: [] as FakeHls[],
	widgets: [] as FakeWidget[],
	media: new WeakMap<HTMLMediaElement, MediaState>(),
}

type MediaState = {
	paused: boolean
	time: number
	buffer: number
	error: { code: number } | null
	loads: string[]
}

function stateOf(el: HTMLMediaElement): MediaState {
	let state = world.media.get(el)
	if (!state) {
		state = { paused: true, time: 0, buffer: 0, error: null, loads: [] }
		world.media.set(el, state)
	}
	return state
}

const audio = () => document.querySelector("audio")
const isPlaylist = (el: HTMLMediaElement) =>
	(el.getAttribute("src") ?? "").includes(".m3u8")
const attached = (el: HTMLMediaElement) =>
	world.hls.find((h) => h.element === el && !h.destroyed)

export class FakeHls {
	static isSupported = () => true
	static Events = { MANIFEST_PARSED: "manifest", ERROR: "error" }
	static ErrorTypes = { NETWORK_ERROR: "network", MEDIA_ERROR: "media" }

	handlers = new Map<string, Handler[]>()
	element: HTMLMediaElement | null = null
	src = ""
	destroyed = false
	loading = true
	parsed = false
	starts = 0

	constructor() {
		world.hls.push(this)
	}
	on(name: string, fn: Handler) {
		this.handlers.set(name, [...(this.handlers.get(name) ?? []), fn])
	}
	emit(name: string, data: unknown) {
		for (const fn of this.handlers.get(name) ?? []) {
			fn(name, data)
		}
	}
	loadSource(src: string) {
		this.src = src
	}
	attachMedia(el: HTMLMediaElement) {
		this.element = el
	}
	startLoad() {
		this.starts += 1
		this.loading = true
	}
	recoverMediaError() {}
	destroy() {
		this.destroyed = true
		if (this.element) {
			const state = stateOf(this.element)
			state.buffer = 0
			state.time = 0
		}
	}
	tick() {
		if (this.destroyed || !this.element || !this.loading) {
			return
		}
		if (!world.up || !world.hlsUp) {
			this.loading = false
			this.emit("error", { fatal: true, type: "network" })
			return
		}
		stateOf(this.element).buffer = HLS_BUFFER
		if (!this.parsed) {
			this.parsed = true
			this.emit("manifest", {})
		}
	}
}

/** Either embedded player. The app only ever sees it through its own API. */
export class FakeWidget {
	playing = false
	ready = false
	position = 0
	duration = 3600
	volume = 100
	seeks: number[] = []
	events: Record<string, Handler[]> = {}

	constructor(
		public kind: "soundcloud" | "mixcloud",
		public frame: HTMLIFrameElement,
	) {
		world.widgets.push(this)
	}
	get url() {
		return decodeURIComponent(this.frame.getAttribute("src") ?? "")
	}
	get gone() {
		return !this.frame.isConnected
	}
	on(name: string, fn: Handler) {
		this.events[name] = [...(this.events[name] ?? []), fn]
	}
	close() {
		this.events = {}
	}
	emit(name: string, value?: unknown) {
		for (const fn of [...(this.events[name] ?? [])]) {
			fn(value)
		}
	}
	play() {
		if (world.deadPlayers) {
			return
		}
		// A Mixcloud player that has finished stays finished.
		if (this.kind === "mixcloud" && this.position >= this.duration) {
			this.emit("end")
			return
		}
		if (this.position >= this.duration) {
			this.position = 0
		}
		if (!this.playing) {
			this.playing = true
			this.emit("play")
		}
	}
	pause() {
		if (this.playing) {
			this.playing = false
			this.emit("pause")
		}
	}
	seek(to: number) {
		this.seeks.push(to)
		this.position = to
	}
	tick() {
		if (this.gone || !this.playing) {
			return
		}
		this.position += TICK / 1000
		if (this.position >= this.duration) {
			this.playing = false
			this.emit("end")
			return
		}
		this.emit("progress", this.position)
	}
}

export function soundcloud(frame: HTMLIFrameElement) {
	const existing = world.widgets.find((w) => w.frame === frame)
	const w = existing ?? new FakeWidget("soundcloud", frame)
	if (!existing) {
		setTimeout(() => {
			w.ready = true
			w.emit("ready")
		}, 1000)
	}
	return {
		on: (name: string, fn: Handler) =>
			name === "playProgress"
				? w.on("progress", (pos) => fn({ currentPosition: pos * 1000 }))
				: w.on(name === "finish" ? "end" : name, fn),
		getDuration: (fn: Handler) => fn(w.duration * 1000),
		seekTo: (ms: number) => w.seek(ms / 1000),
		play: () => w.play(),
		pause: () => w.pause(),
		setVolume: (v: number) => {
			w.volume = v
		},
		close: () => w.close(),
	}
}

export function mixcloud(frame: HTMLIFrameElement) {
	const w = new FakeWidget("mixcloud", frame)
	return {
		ready: new Promise<void>((resolve) => {
			setTimeout(() => {
				w.ready = true
				resolve()
			}, 1000)
		}),
		on: (name: string, fn: Handler) => w.on(name === "ended" ? "end" : name, fn),
		getDuration: async () => (w.position > 0 ? w.duration : 0),
		seek: async (to: number) => w.seek(to),
		play: async () => w.play(),
		pause: async () => w.pause(),
		setVolume: async (v: number) => {
			w.volume = v * 100
		},
		close: () => w.close(),
	}
}

function tickAudio(el: HTMLMediaElement) {
	const state = stateOf(el)
	if (isPlaylist(el)) {
		if (!attached(el)) {
			return
		}
	} else if (world.up && !state.paused) {
		state.buffer = DIRECT_BUFFER
	}
	if (state.paused || state.buffer <= 0) {
		return
	}
	state.time += TICK / 1000
	state.buffer -= TICK / 1000
	el.dispatchEvent(new Event("timeupdate"))
}

/** Moves the outside world on by one step. Driven by the test's fake clock. */
function tick() {
	for (const h of world.hls) {
		h.tick()
	}
	const el = audio()
	if (el) {
		tickAudio(el)
	}
	for (const w of world.widgets) {
		w.tick()
	}
}

export function startClock() {
	return setInterval(tick, TICK)
}

/**
 * Everything making a sound right now, by address.
 *
 * More than one entry is always a bug, whatever the test was about.
 */
export function heard(): string[] {
	const out: string[] = []
	const el = audio()
	if (el) {
		const state = stateOf(el)
		if (!state.paused && state.buffer > 0 && el.getAttribute("src")) {
			out.push((attached(el)?.src ?? el.src).replace(/[?&]_reconnect=\d+/, ""))
		}
	}
	for (const w of world.widgets) {
		if (w.playing && !w.gone) {
			out.push(w.url)
		}
	}
	return out
}

export const element = () => {
	const el = audio()
	return el ? { el, ...stateOf(el) } : null
}

export const widget = () => [...world.widgets].reverse().find((w) => !w.gone) ?? null

export const sentTo = (name: string) =>
	world.sent.filter((m) => m.name === name).map((m) => m.args)

export function fromMain(name: string, ...args: unknown[]) {
	for (const fn of [...(world.listeners.get(name) ?? [])]) {
		fn(new Event(name), ...args)
	}
}

export function network(up: boolean) {
	world.up = up
	Object.defineProperty(navigator, "onLine", { value: up, configurable: true })
	window.dispatchEvent(new Event(up ? "online" : "offline"))
}

function slot(name: string, index: number, detailed: boolean) {
	const start = LIVE_START + (index - 0.5) * 3_600_000
	return {
		broadcast_title: name,
		start_timestamp: new Date(start).toISOString(),
		end_timestamp: new Date(start + 3_600_000).toISOString(),
		links: [
			{
				rel: "details",
				href: `https://www.nts.live/api/v2/shows/show-${index}/episodes/ep-${index}`,
			},
		],
		embeds: detailed
			? {
					details: {
						name,
						location_long: "London",
						show_alias: `show-${index}`,
						episode_alias: `ep-${index}`,
						genres: [{ id: "ambient", value: "Ambient" }],
						moods: [],
						// The one on now is a repeat, and the one after it is new.
						audio_sources: index === 0 ? [{ source: "soundcloud" }] : [],
					},
				}
			: {},
	}
}

/** A channel's schedule, starting some hours after the usual one. */
export const channelData = (n: number, later = 0) => ({
	now: slot(`Morning ${n}`, later, true),
	next: slot(`Afternoon &amp; Tea ${n}`, later + 1, true),
	next2: slot(`Evening ${n}`, later + 2, false),
})

const MIXTAPES = ["Poolside", "Slow Focus"].map((title, i) => ({
	mixtape_alias: title.toLowerCase().replace(" ", "-"),
	title,
	subtitle: `Subtitle ${i}`,
	description: "",
	audio_stream_endpoint: `https://stream-mixtape-geo.ntslive.net/mixtape${i}`,
	audio_stream_endpoint_hls_aac: `https://streams.radiomast.io/mix${i}/hls.m3u8`,
}))

/** An episode the way the show and collection endpoints describe one. */
export const episodeData = (show: string, n: number) => ({
	name: `${show} ${n}`,
	show_alias: show.toLowerCase().replaceAll(" ", "-"),
	episode_alias: `ep-${n}`,
	broadcast: new Date(LIVE_START - n * 7 * 86_400_000).toISOString(),
	location_long: "Berlin",
	media: {
		background_large: `https://media2.ntslive.co.uk/resize/1600x1600/${n}.jpeg`,
	},
	genres: [{ id: "genres-jazz", value: "Jazz" }],
	moods: [],
})

/** And the way search, explore and "similar" do. */
export const resultData = (title: string) => ({
	title,
	article: {
		path: `/shows/${title.toLowerCase().replaceAll(" ", "-")}/episodes/one`,
	},
	local_date: "01 Dec 2026",
	location: "Tokyo",
	image: {},
	genres: [{ id: "jazz", name: "Jazz" }],
	moods: [],
})

const SHOW_LENGTH = 30

function pageOf(url: string, count: number, make: (n: number) => object) {
	const params = new URL(url).searchParams
	const offset = Number(params.get("offset") ?? 0)
	// What NTS does whatever it is asked for, outside search.
	const limit = url.includes("/search?") ? 24 : 12
	const size = Math.min(Number(params.get("limit") ?? limit), limit)
	const results = Array.from({ length: count }, (_, i) => make(i)).slice(
		offset,
		offset + size,
	)
	return { results, metadata: { resultset: { count, offset, limit: size } } }
}

function answer(url: string): object {
	const show = /\/shows\/([^/?]+)/.exec(url)?.[1]
	if (url.endsWith("/live")) {
		if (world.schedule) {
			return world.schedule()
		}
		return { results: [channelData(1), channelData(2)] }
	}
	if (url.includes("/mixtapes")) {
		return { results: MIXTAPES }
	}
	if (url.includes("/similar")) {
		return { results: [resultData("Something Similar"), { title: "Not a show" }] }
	}
	if (show && url.includes("/episodes?")) {
		return pageOf(url, SHOW_LENGTH, (n) => episodeData(show, n))
	}
	if (show) {
		return { name: `The ${show} Show`, description: "All about it", media: {} }
	}
	if (url.includes("/collections/")) {
		const name = url.includes("nts-picks") ? "Picked" : "Added"
		return pageOf(url, 12, (n) => episodeData(name, n))
	}
	if (url.includes("/search?")) {
		const q = new URL(url).searchParams.get("q")
		return pageOf(url, q === "nothing" ? 0 : 40, (n) => resultData(`Found ${n}`))
	}
	if (url.includes("/search/episodes")) {
		return pageOf(url, 20, (n) => resultData(`Explored ${n}`))
	}
	return { results: [], metadata: { resultset: { count: 0 } } }
}

async function fakeFetch(input: RequestInfo | URL) {
	const url = String(input)
	world.asked.push(url)
	if (!world.up || !world.ntsUp) {
		throw new TypeError("Failed to fetch")
	}
	return new Response(JSON.stringify(answer(url)), { status: 200 })
}

export function recording(
	name: string,
	source: "soundcloud" | "mixcloud" | null = "soundcloud",
) {
	const alias = name.toLowerCase().replaceAll(" ", "-")
	return {
		url: `https://www.nts.live/shows/${alias}/episodes/${alias}`,
		name,
		date: new Date("2026-12-01T00:00:00Z"),
		tracklist: [{ artist: "Artist", title: "Track" }],
		location: "Berlin",
		image: "",
		genres: [],
		moods: [],
		source: source
			? { source, url: `https://www.${source}.com/${alias}` }
			: undefined,
	}
}

export function installFakes() {
	const proto = HTMLMediaElement.prototype
	const define = (name: string, get: (this: HTMLMediaElement) => unknown) =>
		Object.defineProperty(proto, name, { configurable: true, get })
	define("paused", function () {
		return stateOf(this).paused
	})
	define("currentTime", function () {
		return stateOf(this).time
	})
	define("error", function () {
		return stateOf(this).error
	})
	define("buffered", function () {
		const { time, buffer } = stateOf(this)
		return { length: 1, start: () => 0, end: () => time + buffer }
	})
	proto.load = function () {
		const state = stateOf(this)
		state.loads.push(this.src)
		state.time = 0
		state.buffer = 0
		state.error = null
	}
	proto.play = async function () {
		const state = stateOf(this)
		if (!isPlaylist(this) && !world.up) {
			state.error = { code: 4 }
			this.dispatchEvent(new Event("error"))
			throw new Error("NotSupportedError")
		}
		if (state.paused) {
			state.paused = false
			this.dispatchEvent(new Event("play"))
		}
	}
	proto.pause = function () {
		const state = stateOf(this)
		if (!state.paused) {
			state.paused = true
			this.dispatchEvent(new Event("pause"))
		}
	}
	;(proto as any).setSinkId = async () => {}

	const win = window as any
	win.electron = {
		once: (name: string, fn: Handler) => win.electron.addListener(name, fn),
		addListener(name: string, fn: Handler) {
			const set = world.listeners.get(name) ?? new Set()
			set.add(fn)
			world.listeners.set(name, set)
			return () => set.delete(fn)
		},
		removeAllListeners: (name: string) => world.listeners.delete(name),
		send: (name: string, ...args: any[]) => world.sent.push({ name, args }),
		invoke: async (name: string, ...args: any[]) =>
			world.replies[name]?.(...args) ?? null,
	}
	win.fetch = fakeFetch
	win.MediaMetadata = class {
		constructor(init: object) {
			Object.assign(this, init)
		}
	}
	const actions: Record<string, Handler | null> = {}
	Object.defineProperty(navigator, "mediaSession", {
		configurable: true,
		value: {
			metadata: null,
			playbackState: "none",
			actions,
			setActionHandler: (name: string, fn: Handler | null) => {
				actions[name] = fn
			},
			setPositionState: () => {},
		},
	})
	Object.defineProperty(navigator, "mediaDevices", {
		configurable: true,
		value: {
			enumerateDevices: async () => [
				{ kind: "audiooutput", deviceId: "desk", label: "Desk speakers" },
			],
			addEventListener: () => {},
			removeEventListener: () => {},
		},
	})
	win.IntersectionObserver = class {
		observe() {}
		disconnect() {}
		unobserve() {}
	}
	win.ResizeObserver = win.IntersectionObserver
	win.matchMedia = () => ({
		matches: false,
		addEventListener() {},
		removeEventListener() {},
	})
}

export function resetWorld() {
	world.sent = []
	world.asked = []
	world.hls = []
	world.widgets = []
	world.replies = {}
	world.listeners.clear()
	world.up = true
	world.hlsUp = true
	world.ntsUp = true
	world.schedule = null
	world.deadPlayers = false
	Object.defineProperty(navigator, "onLine", { value: true, configurable: true })
}
