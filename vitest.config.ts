import react from "@vitejs/plugin-react"
import tspaths from "vite-tsconfig-paths"
import { defineConfig } from "vitest/config"

export default defineConfig({
	plugins: [react(), tspaths()],
	test: {
		environment: "jsdom",
		include: ["test/**/*.test.{ts,tsx}"],
		setupFiles: ["test/setup.ts"],
		// Some tests play through a quarter of an hour, which takes a few seconds
		// here and can take over five on a busy build machine.
		testTimeout: 20_000,
		// Class names come through as written, so a test can find a part of the
		// screen that has no label of its own.
		css: { modules: { classNameStrategy: "non-scoped" } },
	},
})
