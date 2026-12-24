import { promises as fs } from "node:fs"
import path from "node:path"
import { app } from "electron"

import { type Library, clean, combine, empty } from "~/lib/library"
import { serialise, writeJson } from "./atomic"
import * as diagnostics from "./diagnostics"

const filename = path.join(app.getPath("userData"), "library.json")
const backup = `${filename}.backup`

const queue = serialise((err) =>
	diagnostics.record("library write failed", String(err)),
)

// Set when the file is there but could not be understood. Saving over it would
// turn a bad read into lost favourites, so a copy is kept first.
let damaged = false

// Set when the file is there but could not be opened. What the interface has is
// then only what was added since, so it may not replace what is on disk.
let unopened = false
// What was in the file once it did open. Kept for as long as the app is running,
// because the interface goes on saving without it.
let missed: Library | null = null

// Virus scanners and sync tools hold a file for a moment at a time.
const TRIES = 5
const PAUSE = 150

const notThere = (err: unknown) => (err as NodeJS.ErrnoException)?.code === "ENOENT"

async function open(): Promise<string | null> {
	for (let attempt = 1; ; attempt += 1) {
		try {
			return await fs.readFile(filename, "utf-8")
		} catch (err) {
			if (notThere(err)) {
				return null
			}
			if (attempt === TRIES) {
				throw err
			}
			await new Promise((done) => setTimeout(done, PAUSE))
		}
	}
}

export async function read(): Promise<Library> {
	let content: string | null
	try {
		content = await open()
	} catch (err) {
		unopened = true
		diagnostics.record("library could not be opened", String(err))
		return empty()
	}
	if (content === null) {
		return empty()
	}
	try {
		const library = clean(JSON.parse(content))
		unopened = false
		missed = null
		void backUp(library)
		return library
	} catch {
		damaged = true
		diagnostics.record("library unreadable", `${content.length} bytes`)
		return readBackup()
	}
}

function readBackup(): Promise<Library> {
	return fs
		.readFile(backup, "utf-8")
		.then((text) => clean(JSON.parse(text)))
		.catch(empty)
}

/** Keeps a copy from each start, unless there is nothing in it worth having. */
function backUp(library: Library): Promise<void> {
	return queue(async function () {
		if (
			library.shows.length + library.episodes.length + library.moments.length >
			0
		) {
			await writeJson(backup, library)
		}
	})
}

export function write(library: Library): Promise<void> {
	return queue(async function () {
		if (unopened) {
			// If it still cannot be opened this throws, and nothing is written.
			const content = await open()
			unopened = false
			try {
				missed = content === null ? null : clean(JSON.parse(content))
			} catch {
				damaged = true
				missed = await readBackup()
			}
		}
		if (damaged) {
			await fs.copyFile(filename, `${filename}.damaged`).catch(() => {})
			damaged = false
		}
		const next = clean(library)
		await writeJson(filename, missed ? combine(next, missed) : next)
	})
}
