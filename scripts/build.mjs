// Windows-friendly replacement for the macOS-only Makefile targets:
//   index + preload + client + packages
// Run with: node scripts/build.mjs

import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

import esbuild from "esbuild"

import { forStores, standIn } from "./store.mjs"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const dist = path.join(root, "dist")

fs.mkdirSync(dist, { recursive: true })

console.log("Building app js...")
await esbuild.build({
	entryPoints: [path.join(root, "app/main.ts")],
	bundle: true,
	format: "cjs",
	platform: "node",
	external: ["electron"],
	loader: { ".png": "file" },
	define: { __STORE__: String(forStores) },
	plugins: [
		{
			name: "store-pictures",
			setup(build) {
				build.onResolve({ filter: /\.png$/ }, (args) => ({
					path: standIn(path.resolve(args.resolveDir, args.path)),
				}))
			},
		},
	],
	outfile: path.join(dist, "index.cjs"),
})

console.log("Copying preload.js...")
fs.copyFileSync(path.join(root, "app/preload.js"), path.join(dist, "preload.js"))

// castv2 reads its protobuf schema off disk at runtime, with
// `protobuf.load(__dirname + "/cast_channel.proto")`. Bundling rewrites
// __dirname to the output directory, so without this the file is simply absent
// and every Cast message throws "extension not loaded yet" the moment someone
// tries to cast. It is copied next to the bundle so that path resolves.
//
// Verified by bundling castv2 the same way and watching it fail to open the
// file, then succeed once it was there.
console.log("Copying cast protobuf schema...")
const castProto = path.join(root, "node_modules/castv2/lib/cast_channel.proto")
if (!fs.existsSync(castProto)) {
	// Failing the build is the point: shipping without it produces an app whose
	// cast button silently does nothing.
	throw new Error(`cast_channel.proto not found at ${castProto}`)
}
fs.copyFileSync(castProto, path.join(dist, "cast_channel.proto"))

console.log("Building client...")
fs.rmSync(path.join(dist, "client"), { recursive: true, force: true })
const vite = await import("vite")
await vite.build({ root })

console.log("Writing dist/package.json...")
const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"))
// app.getName() reads this, and it ends up on the window, the menu and the
// userData path.
pkg.productName = forStores ? "Slow Dial" : "NTS Desktop"
pkg.dependencies = undefined
pkg.devDependencies = undefined
pkg.pnpm = undefined
fs.writeFileSync(path.join(dist, "package.json"), JSON.stringify(pkg, null, 2))

console.log("Done.")
