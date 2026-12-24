import { randomUUID } from "node:crypto"
import { promises as fs, existsSync, writeFileSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { net, app } from "electron"

import {
	type ProblemArea,
	type ProblemKind,
	type UsageEvent,
	firsts,
	scrub,
	whereFrom,
} from "~/lib/usage"
import { serialise, writeJson } from "./atomic"
import { fromStore } from "./store"

/**
 * Sends the usage data described in docs/usage-data.md, and nothing else.
 *
 * Everything here gives up quietly. Being unable to count something is never
 * worth a listener noticing.
 */

// Where it goes. Emptied, nothing is asked, collected or stored: do that in a fork.
const ADDRESS = "https://nts-desktop-usage.nicholaspjm.workers.dev"

// Working on the app is not using it, so only installed copies report. The
// variable is for trying this out against a server on this computer.
const SERVER = process.env.NTS_USAGE_SERVER ?? (app.isPackaged ? ADDRESS : "")

/** Whether to ask about any of this. Pointless while there is nowhere to send it. */
export const available = SERVER !== ""

const FLUSH = 5 * 60 * 1000
const BATCH = 200
// Kept while offline. Past this the oldest go, so the file cannot grow forever.
const KEEP = 1000
// The server refuses anything older.
const TOO_OLD = 30 * 24 * 60 * 60 * 1000
const PROBLEMS_PER_RUN = 20

type Waiting = UsageEvent & { time: string; hour: number; weekday: number }

type State = {
	// Installed before there was any usage data, so not a new copy. Otherwise
	// everyone who updated would look like they had just arrived.
	older: boolean
	lastDay: string | null
	lastVersion: string | null
	install: string | null
	firstOpen: string | null
	milestones: string[]
	settings: Record<string, string>
	waiting: Waiting[]
	// An ID whose data still has to be deleted, if that has not got through yet.
	forget: string | null
}

const blank = (): State => ({
	older: false,
	lastDay: null,
	lastVersion: null,
	install: null,
	firstOpen: null,
	milestones: [],
	settings: {},
	waiting: [],
	forget: null,
})

const filename = path.join(app.getPath("userData"), "usage.json")
const queue = serialise()

let state: State = blank()
let ready = false
// Both off until the saved choices have been read, so nothing goes out early.
let counting = false
let detailed = false
let problems = 0
const opened = Date.now()
const seen = new Set<string>()

const save = () => queue(() => writeJson(filename, state))

const today = () => new Date().toISOString().slice(0, 10)

function machine() {
	const [major, minor, build] = os.release().split(".").map(Number)
	const system =
		process.platform === "darwin"
			? process.getSystemVersion().split(".").slice(0, 2).join(".")
			: process.platform === "win32"
				? // Windows 11 still calls itself version 10.
					major === 10 && build >= 22000
					? "11"
					: String(major)
				: `${major}.${minor}`
	return {
		version: app.getVersion(),
		platform: process.platform,
		arch: process.arch,
		system,
	}
}

/** True once there is no reason to send it again, which includes being refused. */
async function post(where: string, body: unknown): Promise<boolean> {
	try {
		const response = await net.fetch(`${SERVER}${where}`, {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify(body),
			signal: AbortSignal.timeout(15_000),
			credentials: "omit",
		})
		return response.ok || response.status === 400 || response.status === 413
	} catch {
		return false
	}
}

export async function start(choices: {
	counts: boolean
	detailed: boolean
}): Promise<void> {
	if (!SERVER) {
		return
	}
	try {
		state = { ...blank(), ...JSON.parse(await fs.readFile(filename, "utf-8")) }
	} catch {
		// Nothing kept yet. Settings or a history mean the app has been here longer.
		state.older = ["preferences.json", "history.json"].some((name) =>
			existsSync(path.join(app.getPath("userData"), name)),
		)
	}
	ready = true
	counting = choices.counts
	const known = state.install !== null
	setDetailed(choices.detailed)

	const version = app.getVersion()
	if (state.lastVersion && state.lastVersion !== version) {
		problem("update-ok", "update", `from ${state.lastVersion}`)
	}
	state.lastVersion = version
	void save()
	setInterval(flush, FLUSH)
	if (known) {
		record({ kind: "session", name: "open" })
	}
	if (state.firstOpen && state.firstOpen.slice(0, 10) !== today()) {
		record({ kind: "milestone", name: "second-day" })
	}
	void flush()
}

/** The last thing before quitting, so it cannot wait for a file to be written. */
export function close(): void {
	if (!ready) {
		return
	}
	record({
		kind: "session",
		name: "close",
		seconds: Math.round((Date.now() - opened) / 1000),
	})
	try {
		writeFileSync(filename, JSON.stringify(state))
	} catch {}
	ready = false
}

export function setCounting(on: boolean): void {
	counting = on
}

export function setDetailed(on: boolean): void {
	detailed = on
	if (!ready) {
		return
	}
	if (on && !state.install) {
		state.install = randomUUID()
		state.firstOpen ??= new Date().toISOString()
		record({ kind: "milestone", name: "opened" })
		record({ kind: "session", name: "open" })
		void save()
	}
	if (!on && state.install) {
		state.forget = state.install
		state = { ...state, install: null, waiting: [], milestones: [], settings: {} }
		void save()
		void flush()
	}
}

let sending = ""

/** Counts this computer once for the day it was used on. */
export async function active(): Promise<void> {
	const day = today()
	if (!ready || !counting || state.lastDay === day || sending === day) {
		return
	}
	sending = day
	const sent = await post("/v1/day", {
		day,
		...machine(),
		source: fromStore ? "store" : "github",
		...firsts(day, state.lastDay),
		...(state.older ? { firstEver: false } : null),
	})
	sending = ""
	if (sent) {
		state.lastDay = day
		void save()
	}
}

export function problem(
	kind: ProblemKind,
	area: ProblemArea,
	message: string,
	stack?: string,
): void {
	const clean = scrub(message)
	const key = `${kind} ${area} ${clean}`
	// The same fault in a loop is one fault.
	if (!ready || !counting || seen.has(key) || problems >= PROBLEMS_PER_RUN) {
		return
	}
	seen.add(key)
	problems += 1
	void post("/v1/problem", {
		day: today(),
		...machine(),
		kind,
		area,
		message: clean,
		where: whereFrom(stack),
	})
}

export function record(event: UsageEvent): void {
	if (!ready || !detailed || !state.install) {
		return
	}
	const now = new Date()
	const next = { ...event }

	if (next.kind === "milestone") {
		// First steps only mean something for someone new.
		if (state.older || state.milestones.includes(next.name)) {
			return
		}
		state.milestones.push(next.name)
		const since = Date.parse(state.firstOpen ?? "")
		next.seconds = Number.isNaN(since)
			? 0
			: Math.round((now.getTime() - since) / 1000)
	}

	if (next.kind === "setting") {
		const mark = `${today()} ${next.value}`
		if (state.settings[next.name] === mark) {
			return
		}
		state.settings[next.name] = mark
	}

	state.waiting.push({
		...next,
		time: now.toISOString(),
		hour: now.getHours(),
		weekday: now.getDay() || 7,
	})
	state.waiting = state.waiting.slice(-KEEP)
	if (state.waiting.length >= BATCH) {
		void flush()
	} else {
		void save()
	}
}

let flushing = false

export async function flush(): Promise<void> {
	if (!ready || flushing) {
		return
	}
	flushing = true
	try {
		if (state.forget && (await post("/v1/forget", { install: state.forget }))) {
			state.forget = null
			await save()
		}
		const oldest = Date.now() - TOO_OLD
		state.waiting = state.waiting.filter((e) => Date.parse(e.time) > oldest)
		while (detailed && state.install && state.waiting.length > 0) {
			const batch = state.waiting.slice(0, BATCH)
			const { install } = state
			const sent = await post("/v1/events", {
				install,
				...machine(),
				events: batch.map((e) => ({
					...e,
					seconds: e.seconds ?? null,
					value: e.value ?? null,
				})),
			})
			// Turned off while that was on its way, so what is left is not ours.
			if (!sent || state.install !== install) {
				break
			}
			state.waiting = state.waiting.filter((e) => !batch.includes(e))
			await save()
		}
	} finally {
		flushing = false
	}
}

/** For the few features that live in this half of the app. */
export const used = (name: string) => record({ kind: "use", name })
