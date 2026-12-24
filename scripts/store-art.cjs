// Draws every icon the store version needs from logos/store/mark.svg.
// Run with: npx electron scripts/store-art.cjs

const fs = require("node:fs")
const path = require("node:path")
const { app, BrowserWindow } = require("electron")

const root = path.join(__dirname, "..")
const mark = fs.readFileSync(path.join(root, "logos/store/mark.svg"), "utf8")

/** The mark in a box of its own, `scale` of the smaller side, in one colour. */
function placed(width, height, scale, colour, x = 0.5) {
	const size = Math.min(width, height) * scale
	return mark
		.replaceAll("#ffffff", colour)
		.replace(
			"<svg ",
			`<svg x="${width * x - size / 2}" y="${(height - size) / 2}" width="${size}" height="${size}" `,
		)
}

const svg = (width, height, inside) =>
	`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${inside}</svg>`

const tile = (width, height, scale) =>
	svg(width, height, placed(width, height, scale, "#ffffff"))

const onBlack = (width, height, scale, radius = 0, margin = 0) =>
	svg(
		width,
		height,
		`<rect x="${margin}" y="${margin}" width="${width - margin * 2}" height="${height - margin * 2}" rx="${radius}" fill="#000000"/>${placed(width, height, scale, "#ffffff")}`,
	)

/** The tray icon, with the channel that is on in the corner. */
function tray(number) {
	const badge = number
		? `<mask id="n"><rect width="347" height="300" fill="#ffffff"/><text x="284" y="279" text-anchor="middle" font-family="Arial" font-weight="bold" font-size="96" fill="#000000">${number}</text></mask><rect x="238" y="194" width="92" height="100" fill="#000000" mask="url(#n)"/>`
		: ""
	return svg(347, 300, `${placed(347, 300, 0.82, "#000000", 0.44)}${badge}`)
}

const files = {
	"logos/store/logo.png": onBlack(1024, 1024, 0.72),
	// Apple's shape: a rounded tile with a margin around it.
	"logos/store/mac.png": onBlack(1024, 1024, 0.56, 186, 100),
	"logos/store/menu.png": tray(null),
	"logos/store/menu-one.png": tray("1"),
	"logos/store/menu-two.png": tray("2"),
	"build/store/appx/LargeTile.png": tile(310, 310, 0.45),
	"build/store/appx/SmallTile.png": tile(71, 71, 0.66),
	"build/store/appx/Square150x150Logo.png": tile(150, 150, 0.55),
	"build/store/appx/Wide310x150Logo.png": tile(310, 150, 0.55),
	"build/store/appx/StoreLogo.png": onBlack(50, 50, 0.76),
	"build/store/appx/Square44x44Logo.png": onBlack(44, 44, 0.76),
	"build/store/appx/Square44x44Logo.targetsize-256.png": onBlack(256, 256, 0.76),
}
for (const size of [16, 32, 256]) {
	files[`build/store/appx/Square44x44Logo.targetsize-${size}_altform-unplated.png`] =
		onBlack(size, size, 0.76, size * 0.16)
}

app.commandLine.appendSwitch("force-device-scale-factor", "1")
app.whenReady().then(async () => {
	const window = new BrowserWindow({ show: false })
	await window.loadURL("data:text/html,<body></body>")
	for (const [name, source] of Object.entries(files)) {
		const png = await window.webContents.executeJavaScript(`(async () => {
			const image = new Image()
			image.src = "data:image/svg+xml;base64,${Buffer.from(source).toString("base64")}"
			await image.decode()
			const canvas = new OffscreenCanvas(image.width, image.height)
			canvas.getContext("2d").drawImage(image, 0, 0)
			const blob = await canvas.convertToBlob({ type: "image/png" })
			return [...new Uint8Array(await blob.arrayBuffer())]
		})()`)
		fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true })
		fs.writeFileSync(path.join(root, name), Buffer.from(png))
	}
	console.log(`Drew ${Object.keys(files).length} icons.`)
	app.exit(0)
})
