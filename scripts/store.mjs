// The version for the Microsoft Store and the Mac App Store has its own name, logo
// and typeface, because NTS's are not ours to put there and Univers is not free.
// Build it with STORE=1. Each picture and font in a "store" folder stands in for
// the one of the same name a folder up.

import fs from "node:fs"
import path from "node:path"

export const forStores = process.env.STORE === "1"

const own = /[\\/](logos|font)[\\/]([^\\/]+)$/

/** The file to use for this one, given its full path. */
export function standIn(file) {
	const found = forStores && own.exec(file)
	if (!found) {
		return file
	}
	const other = path.join(path.dirname(file), "store", found[2])
	if (!fs.existsSync(other)) {
		throw new Error(`the store version has nothing to use for ${file}`)
	}
	return other
}
