import path from "node:path"

import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"
import tspaths from "vite-tsconfig-paths"

import { forStores, standIn } from "./scripts/store.mjs"

const root = import.meta.dirname

export default defineConfig({
	build: {
		manifest: true,
		outDir: "./dist/client",
	},
	define: { __STORE__: String(forStores) },
	resolve: {
		alias: [
			"logos/nts.svg",
			"logos/splash.svg",
			"font/regular.woff2",
			"font/bold.woff2",
		].map((file) => ({
			find: new RegExp(`^(\\.\\./)+${file.replace(".", "\\.")}$`),
			replacement: standIn(path.join(root, file)),
		})),
	},
	plugins: [react(), tspaths()],
})
