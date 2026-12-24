import { promises as fs } from "node:fs"
import path from "node:path"
import { app } from "electron"

import { type Library, clean, empty } from "~/lib/library"
import { serialise, writeJson } from "./atomic"
import * as diagnostics from "./diagnostics"

const filename = path.join(app.getPath("userData"), "library.json")

const queue = serialise((err) =>
	diagnostics.record("library write failed", String(err)),
)

// Set when the file is there but could not be understood. Saving over it would
// turn a bad read into lost favourites, so a copy is kept first.
let damaged = false

export async function read(): Promise<Library> {
	let content: string
	try {
		content = await fs.readFile(filename, "utf-8")
	} catch {
		return empty()
	}
	try {
		return clean(JSON.parse(content))
	} catch {
		damaged = true
		diagnostics.record("library unreadable", `${content.length} bytes`)
		return empty()
	}
}

export function write(library: Library): Promise<void> {
	return queue(async function () {
		if (damaged) {
			await fs.copyFile(filename, `${filename}.damaged`).catch(() => {})
			damaged = false
		}
		await writeJson(filename, clean(library))
	})
}
