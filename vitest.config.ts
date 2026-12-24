import react from "@vitejs/plugin-react"
import tspaths from "vite-tsconfig-paths"
import { defineConfig } from "vitest/config"

export default defineConfig({
	plugins: [react(), tspaths()],
	test: {
		environment: "jsdom",
		include: ["test/**/*.test.{ts,tsx}"],
		setupFiles: ["test/setup.ts"],
		// Class names come through as written, so a test can find a part of the
		// screen that has no label of its own.
		css: { modules: { classNameStrategy: "non-scoped" } },
	},
})
