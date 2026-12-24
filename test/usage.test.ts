import { promises as fs } from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

import { defaults } from "~/lib/preferences"
import { firsts, scrub, settingsOf, weekOf, whereFrom } from "~/lib/usage"

const electron = vi.hoisted(() => ({ folder: "", fetch: (() => {}) as any }))
vi.mock("electron", () => ({
	app: {
		isPackaged: true,
		getPath: () => electron.folder,
		getVersion: () => "0.9.0",
	},
	net: { fetch: (...args: any[]) => electron.fetch(...args) },
}))

type Sent = { where: string; body: any }
let sent: Sent[] = []
let online = true
let status = 200

/** Starts the app's usage module from cold, as a fresh launch would. */
async function launch(choices: { counts: boolean; detailed: boolean }) {
	vi.resetModules()
	vi.stubEnv("NTS_USAGE_SERVER", "https://usage.test")
	const usage = await import("~/app/usage")
	await usage.start(choices)
	return usage
}

const to = (where: string) =>
	sent.filter((s) => s.where === where).map((s) => s.body)
const settle = () => new Promise((resolve) => setTimeout(resolve, 30))
const setDay = (day: string) => vi.setSystemTime(new Date(`${day}T10:00:00Z`))

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] })
	setDay("2027-01-14")
	electron.folder = await fs.mkdtemp(path.join(os.tmpdir(), "nts-usage-"))
	sent = []
	online = true
	status = 200
	electron.fetch = async (url: string, init: { body: string }) => {
		if (!online) {
			throw new Error("offline")
		}
		sent.push({
			where: url.replace("https://usage.test/v1", ""),
			body: JSON.parse(init.body),
		})
		return { ok: status === 200, status }
	}
})

afterEach(async () => {
	vi.useRealTimers()
	vi.unstubAllEnvs()
	await fs.rm(electron.folder, { recursive: true, force: true, maxRetries: 5 })
})

describe("anonymous counts", () => {
	test("one report a day, with nothing that could link two of them", async () => {
		const usage = await launch({ counts: true, detailed: false })
		await usage.active()
		await usage.active()
		expect(to("/day")).toHaveLength(1)
		expect(to("/day")[0]).toMatchObject({
			day: "2027-01-14",
			version: "0.9.0",
			source: "github",
			firstEver: true,
		})
		expect(Object.keys(to("/day")[0]).sort()).toEqual(
			[
				"arch",
				"day",
				"firstEver",
				"firstOfMonth",
				"firstOfWeek",
				"platform",
				"source",
				"system",
				"version",
			].sort(),
		)
		setDay("2027-01-15")
		await usage.active()
		expect(to("/day")[1]).toMatchObject({
			firstEver: false,
			firstOfWeek: false,
			firstOfMonth: false,
		})
	})

	test("someone updating from an older version is not counted as new", async () => {
		await fs.writeFile(path.join(electron.folder, "preferences.json"), "{}")
		const usage = await launch({ counts: true, detailed: true })
		await usage.active()
		expect(to("/day")[0]).toMatchObject({ firstEver: false, firstOfWeek: true })
		usage.record({ kind: "milestone", name: "first-play" })
		await usage.flush()
		await settle()
		const kinds = to("/events").flatMap((b) => b.events.map((e: any) => e.kind))
		expect(kinds).toContain("session")
		expect(kinds).not.toContain("milestone")
	})

	test("a day missed while offline is not lost to the next try", async () => {
		const usage = await launch({ counts: true, detailed: false })
		online = false
		await usage.active()
		online = true
		await usage.active()
		expect(to("/day")).toHaveLength(1)
	})

	test("switched off means nothing at all", async () => {
		const usage = await launch({ counts: false, detailed: false })
		await usage.active()
		usage.problem("error", "main", "TypeError: x")
		usage.record({ kind: "use", name: "seek" })
		await usage.flush()
		await settle()
		expect(sent).toEqual([])
	})

	test("a fault that repeats is reported once", async () => {
		const usage = await launch({ counts: true, detailed: false })
		for (let i = 0; i < 50; i++) {
			usage.problem("error", "renderer", "TypeError: x is undefined")
		}
		await settle()
		expect(to("/problem")).toHaveLength(1)
	})

	test("moving to a new version is reported", async () => {
		await fs.writeFile(
			path.join(electron.folder, "usage.json"),
			JSON.stringify({ lastVersion: "0.8.9", lastDay: "2027-01-13" }),
		)
		await launch({ counts: true, detailed: false })
		await settle()
		expect(to("/problem")[0]).toMatchObject({ kind: "update-ok", area: "update" })
	})
})

describe("detailed usage", () => {
	test("is kept while offline and sent later, once", async () => {
		const usage = await launch({ counts: true, detailed: true })
		await settle()
		online = false
		usage.record({ kind: "use", name: "seek" })
		await usage.flush()
		online = true
		sent = []
		await usage.flush()
		await usage.flush()
		const names = to("/events").flatMap((b) => b.events.map((e: any) => e.name))
		expect(names).toEqual(["seek"])
	})

	test("is dropped if the server refuses it, and kept if the server is broken", async () => {
		const usage = await launch({ counts: true, detailed: true })
		await settle()
		status = 500
		usage.record({ kind: "use", name: "seek" })
		await usage.flush()
		sent = []
		status = 400
		await usage.flush()
		expect(to("/events")).toHaveLength(1)
		await usage.flush()
		expect(to("/events")).toHaveLength(1)
	})

	test("is dropped once it is too old to be accepted", async () => {
		const usage = await launch({ counts: true, detailed: true })
		await settle()
		online = false
		usage.record({ kind: "use", name: "seek" })
		online = true
		sent = []
		setDay("2027-03-01")
		await usage.flush()
		expect(sent).toEqual([])
	})

	test("survives a restart, with the same ID", async () => {
		const first = await launch({ counts: true, detailed: true })
		await settle()
		const { install } = to("/events")[0]
		online = false
		first.record({ kind: "use", name: "cast" })
		first.close()
		online = true
		sent = []
		await launch({ counts: true, detailed: true })
		await settle()
		expect(to("/events")[0].install).toBe(install)
		const names = to("/events").flatMap((b) => b.events.map((e: any) => e.name))
		expect(names).toContain("cast")
		expect(names).toContain("close")
	})

	test("turning it off deletes what was sent, even if offline at the time", async () => {
		const usage = await launch({ counts: true, detailed: true })
		await settle()
		const { install } = to("/events")[0]
		online = false
		usage.setDetailed(false)
		usage.record({ kind: "use", name: "seek" })
		await settle()
		online = true
		sent = []
		await usage.flush()
		expect(to("/forget")).toEqual([{ install }])
		expect(to("/events")).toEqual([])
		usage.setDetailed(true)
		usage.record({ kind: "use", name: "seek" })
		await usage.flush()
		expect(to("/events").at(-1).install).not.toBe(install)
	})

	test("a milestone is only reached once", async () => {
		const usage = await launch({ counts: true, detailed: true })
		await settle()
		sent = []
		usage.record({ kind: "milestone", name: "first-play" })
		usage.record({ kind: "milestone", name: "first-play" })
		await usage.flush()
		expect(to("/events").flatMap((b) => b.events)).toHaveLength(1)
	})
})

describe("what is taken out of an error message", () => {
	for (const [name, message, gone] of [
		["Windows paths", "ENOENT: open 'C:\\Users\\Sam Smith\\x.json'", "Sam"],
		["bare Windows paths", "cannot read C:\\Users\\Sam Smith\\x.json", "Smith"],
		["Mac paths", "cannot read /Users/sam/Library/x", "sam"],
		["addresses", "Failed https://www.nts.live/shows/secret-show?q=1", "secret"],
		["emails", "bad login sam@example.com", "sam"],
		["quoted text", 'Unexpected token in "Moxie"', "Moxie"],
		["later lines", "TypeError\nsecret second line", "secret"],
	]) {
		test(name, () => {
			expect(scrub(message)).not.toContain(gone)
			expect(scrub(message).length).toBeGreaterThan(5)
		})
	}

	test("and what is useful stays", () => {
		expect(scrub("TypeError: Cannot read properties of undefined")).toBe(
			"TypeError: Cannot read properties of undefined",
		)
		expect(scrub("x".repeat(1000))).toHaveLength(300)
		expect(
			whereFrom("Error: a\n  at play (app://-/assets/index-Ab_1.js:12:345)"),
		).toBe("index-Ab_1.js:12:345")
	})
})

describe("first of the week and month", () => {
	test("weeks start on Monday, across the new year too", () => {
		expect(weekOf("2027-01-03")).toBe("2026-12-28")
		expect(weekOf("2027-01-04")).toBe("2027-01-04")
		expect(firsts("2027-01-01", "2026-12-31")).toEqual({
			firstEver: false,
			firstOfWeek: false,
			firstOfMonth: true,
		})
		expect(firsts("2027-01-04", "2027-01-03").firstOfWeek).toBe(true)
	})
})

describe("the public list of what is collected", () => {
	test("names every setting, and an audio device is never named", async () => {
		const sent = settingsOf({ ...defaults, outputDevice: "Sam's headphones" })
		expect(JSON.stringify(sent)).not.toContain("Sam")
		const doc = await fs.readFile("docs/usage-data.md", "utf-8")
		const list = /^Settings: ([\s\S]*?)\.\n/m.exec(doc)?.[1] ?? ""
		const listed = [...list.matchAll(/`([a-z-]+)`/g)].map((m) => m[1])
		expect(listed.sort()).toEqual([...Object.keys(sent), "open-at-login"].sort())
	})

	const read = (dir: string): Promise<string[]> =>
		fs
			.readdir(dir, { recursive: true, withFileTypes: true })
			.then((found) =>
				Promise.all(
					found
						.filter((f) => f.isFile() && /\.tsx?$/.test(f.name))
						.map((f) => fs.readFile(path.join(f.parentPath, f.name), "utf-8")),
				),
			)

	test("names every feature the app reports, and no others", async () => {
		const code = [...(await read("app")), ...(await read("client"))].join("\n")
		const reported = new Set(
			[...code.matchAll(/\bused\("([a-z-]+)"\)/g)].map((m) => m[1]),
		)
		for (const name of ["play-live", "play-mixtape", "play-recording"]) {
			expect(code).toContain(`"${name}"`)
			reported.add(name)
		}
		const doc = await fs.readFile("docs/usage-data.md", "utf-8")
		const list = /^Features: ([\s\S]*?)\.\n/m.exec(doc)?.[1] ?? ""
		const listed = [...list.matchAll(/`([a-z-]+)`/g)].map((m) => m[1])
		expect(listed.sort()).toEqual([...reported].sort())
	})
})
