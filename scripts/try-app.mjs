// Opens a packaged copy of the app and uses it: live radio, a mixtape, a
// recording, the library and the sound outputs. Fails if any of it does not work.
// Run with: node scripts/try-app.mjs <path to the executable> [folder for pictures]

import { spawn } from "node:child_process"
import fs from "node:fs"
import path from "node:path"

const [executable, pictures] = process.argv.slice(2)
const PORT = 9333
const wait = (ms) => new Promise((done) => setTimeout(done, ms))

const child = spawn(
	executable,
	[`--remote-debugging-port=${PORT}`, "--mute-audio"],
	{
		// Nothing done here should be counted as somebody using the app.
		env: { ...process.env, NTS_USAGE_SERVER: "http://127.0.0.1:9" },
		stdio: ["ignore", "inherit", "inherit"],
	},
)
let gone = null
child.on("exit", (code, signal) => {
	gone = `the app closed by itself (${code ?? signal})`
})
setTimeout(() => finish("took too long"), 150_000).unref()

function finish(problem) {
	if (problem) {
		console.error(`FAILED: ${problem}`)
	}
	child.kill()
	process.exit(problem ? 1 : 0)
}

async function connect() {
	for (let i = 0; i < 80; i += 1) {
		if (gone) {
			throw new Error(gone)
		}
		const pages = await fetch(`http://127.0.0.1:${PORT}/json`)
			.then((r) => r.json())
			.catch(() => [])
		const page = pages.find((p) => p.type === "page" && p.url.startsWith("app://"))
		if (page) {
			return new WebSocket(page.webSocketDebuggerUrl)
		}
		await wait(500)
	}
	throw new Error("no window opened")
}

try {
	const socket = await connect()
	await new Promise((done) => socket.addEventListener("open", done))
	const waiting = new Map()
	let last = 0
	socket.addEventListener("message", ({ data }) => {
		const message = JSON.parse(data)
		waiting.get(message.id)?.(message)
		waiting.delete(message.id)
	})
	const send = (method, params = {}) =>
		new Promise((done) => {
			last += 1
			waiting.set(last, done)
			socket.send(JSON.stringify({ id: last, method, params }))
		})
	const run = async (expression) => {
		const { result } = await send("Runtime.evaluate", {
			expression,
			awaitPromise: true,
			returnByValue: true,
			userGesture: true,
		})
		if (result.exceptionDetails) {
			throw new Error(result.exceptionDetails.exception?.description)
		}
		return result.result.value
	}
	const until = async (what, expression, seconds) => {
		const start = Date.now()
		while (Date.now() - start < seconds * 1000) {
			if (gone) {
				throw new Error(gone)
			}
			if (await run(expression)) {
				console.log(`ok   ${what} (${((Date.now() - start) / 1000).toFixed(1)} s)`)
				return
			}
			await wait(300)
		}
		await picture("failed")
		throw new Error(`${what}. The bar said: ${await run(BAR)}`)
	}
	const picture = async (name) => {
		if (pictures) {
			const { result } = await send("Page.captureScreenshot")
			fs.mkdirSync(pictures, { recursive: true })
			fs.writeFileSync(
				path.join(pictures, `${name}.png`),
				Buffer.from(result?.data ?? "", "base64"),
			)
		}
	}

	const BAR = `document.querySelector('[class*="_bar_"]')?.innerText.replace(/\\s+/g, " ") ?? ""`
	const press = (label, where = "document") =>
		run(`(() => {
			const button = [...${where}.querySelectorAll("button")].find((b) =>
				(b.getAttribute("aria-label") || b.textContent.trim()).startsWith(${JSON.stringify(label)}))
			if (!button) throw new Error("no button called ${label}")
			button.click()
		})()`)
	const MAIN = `document.querySelector("main[class*=content]")`
	const says = (word) => `/${word}/i.test(${BAR})`
	const moving = `(async () => {
		const at = () => Math.max(0, ...[...document.querySelectorAll("audio")].map((a) => a.currentTime))
		const before = at()
		await new Promise((done) => setTimeout(done, 1500))
		return at() > before + 1
	})()`

	await until(
		"the schedule arrives",
		`${MAIN}?.querySelectorAll("article h2").length === 2 && !/Loading/.test(${MAIN}.innerText)`,
		40,
	)
	await wait(1500)
	await picture("live")
	await press("1", `document.querySelector('[class*="_bar_"]')`)
	await until("live radio plays", says("live"), 30)
	await until("and the sound moves on", moving, 10)

	await press("Mixtapes")
	await until("mixtapes arrive", `${MAIN}.querySelectorAll("h2").length > 5`, 20)
	await run(`${MAIN}.querySelector('button[aria-label^="Play "]').click()`)
	await until("a mixtape plays", `!${says("connecting|loading")} && ${moving}`, 30)

	await run(
		`electron.send("open-url", "https://www.nts.live/shows/loraine-james/episodes/loraine-james-7th-july-2022")`,
	)
	await until("an episode opens", `/Loraine James/.test(${MAIN}.innerText)`, 20)
	await press("Play", MAIN)
	await until("a recording plays", says("playing"), 40)
	await wait(3000)
	await picture("recording")

	await press("Save", MAIN)
	await until(
		"the library is saved",
		`electron.invoke("library").then((l) => l.episodes.length > 0)`,
		10,
	)
	const outputs = await run(
		`navigator.mediaDevices.enumerateDevices().then((all) => all.filter((d) => d.kind === "audiooutput").map((d) => d.label || "(no name)"))`,
	)
	console.log(`     sound outputs seen: ${outputs.join(", ") || "none"}`)

	await press("Settings")
	await wait(500)
	await run(`${MAIN}.scrollTop = 99999`)
	await wait(300)
	await picture("settings")
	console.log(
		`     About says: ${await run(`${MAIN}.innerText.match(/^.*unofficial.*$/im)?.[0]`)}`,
	)
	finish()
} catch (error) {
	finish(error.message)
}
