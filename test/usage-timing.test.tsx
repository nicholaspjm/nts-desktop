import { act, renderHook } from "@testing-library/react"
import { afterEach, beforeEach, expect, test, vi } from "vitest"

const sent = vi.hoisted(() => [] as any[])
vi.mock("~/client/electron", () => ({
	electron: { send: (_name: string, event: any) => sent.push(event) },
}))

import { useListeningUsage, useViewUsage } from "~/client/lib/usage"

const MINUTE = 60_000
const pass = (ms: number) => act(async () => vi.advanceTimersByTime(ms))
const lengths = (kind: string) =>
	sent.filter((e) => e.kind === kind).map((e) => e.seconds)

beforeEach(() => {
	vi.useFakeTimers()
	sent.length = 0
})
afterEach(() => vi.useRealTimers())

const live = {
	what: "live-1" as string | null,
	status: "playing" as const,
	casting: false,
	offline: false,
	position: 0,
}

test("long listening is reported in pieces, and the rest on stopping", async () => {
	const { rerender } = renderHook((now) => useListeningUsage(now), {
		initialProps: live,
	})
	await pass(25 * MINUTE)
	expect(lengths("listen")).toEqual([600, 600])
	rerender({ ...live, what: null })
	expect(lengths("listen")).toEqual([600, 600, 300])
	expect(sent.find((e) => e.kind === "listen")).toMatchObject({
		name: "live-1",
		value: "local",
	})
})

test("quitting reports what was playing, once", async () => {
	const { unmount } = renderHook(() => useListeningUsage(live))
	await pass(2 * MINUTE)
	window.dispatchEvent(new Event("pagehide"))
	unmount()
	expect(lengths("listen")).toEqual([120])
})

test("time asleep is not time listening", async () => {
	const { unmount } = renderHook(() => useListeningUsage(live))
	await pass(MINUTE)
	vi.setSystemTime(Date.now() + 8 * 60 * MINUTE)
	await pass(MINUTE)
	unmount()
	expect(lengths("listen")[0]).toBeLessThan(200)
})

test("a page is not being looked at while the window is hidden", async () => {
	const { rerender, unmount } = renderHook(
		({ shown }) => useViewUsage("home", shown),
		{ initialProps: { shown: true } },
	)
	await pass(30_000)
	rerender({ shown: false })
	await pass(60 * MINUTE)
	unmount()
	expect(lengths("view")).toEqual([30])
})
