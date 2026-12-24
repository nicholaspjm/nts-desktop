// Checks that what an installed copy will read matches what is being released.
// Run with: node scripts/check-update-files.mjs <folder> <win|mac>

import { createHash } from "node:crypto"
import fs from "node:fs"
import path from "node:path"

const [folder, platform] = process.argv.slice(2)
const manifest = platform === "mac" ? "latest-mac.yml" : "latest.yml"
const wanted = platform === "mac" ? /\.zip$/ : /\.exe$/

const text = fs.readFileSync(path.join(folder, manifest), "utf8")
const { version } = JSON.parse(fs.readFileSync("package.json", "utf8"))

const problems = []
const said = /^version: (.+)$/m.exec(text)?.[1].trim()
if (said !== version) {
	problems.push(`${manifest} says ${said}, but this is ${version}`)
}

const files = [...text.matchAll(/- url: (.+)\r?\n\s+sha512: (.+)/g)]
	.map(([, url, sha512]) => ({ url: url.trim(), sha512: sha512.trim() }))
	.filter((f) => wanted.test(f.url))

const expected = platform === "mac" ? 2 : 1
if (files.length !== expected) {
	problems.push(`expected ${expected} update files, found ${files.length}`)
}

for (const { url, sha512 } of files) {
	const file = path.join(folder, url)
	if (!fs.existsSync(file)) {
		problems.push(`${url} is named but is not there`)
		continue
	}
	const actual = createHash("sha512").update(fs.readFileSync(file)).digest("base64")
	if (actual !== sha512) {
		problems.push(`${url} does not match its checksum`)
	}
	if (!fs.existsSync(`${file}.blockmap`)) {
		problems.push(`${url} has no blockmap, so every update would be a full download`)
	}
}

if (problems.length > 0) {
	for (const problem of problems) {
		console.error(problem)
	}
	process.exit(1)
}
console.log(`${manifest} is right: ${files.map((f) => f.url).join(", ")}`)
