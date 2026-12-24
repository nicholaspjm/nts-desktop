import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { createElement } from "react"
import { vi } from "vitest"

import { App } from "~/client/app"
import { forgetEverything } from "~/client/lib/episodes"
import { LibraryProvider } from "~/client/lib/library"
import { type Preferences, PreferencesProvider } from "~/client/lib/preferences"
import type { Library } from "~/lib/library"
import { defaults } from "~/lib/preferences"
import {
	LIVE_START,
	fromMain,
	heard,
	network,
	type recording,
	resetWorld,
	startClock,
	world,
} from "./fakes"

/** Lets time pass, checking the whole way that only one thing is ever heard. */
export async function wait(seconds: number) {
	for (let t = 0; t < seconds; t += 0.5) {
		await act(() => vi.advanceTimersByTimeAsync(500))
		if (heard().length > 1) {
			throw new Error(`two things playing at once: ${heard().join(" and ")}`)
		}
	}
}

export async function openApp(
	preferences: Partial<Preferences> = {},
	library: Partial<Library> = {},
	replies: typeof world.replies = {},
	// Anything already wrong with the outside world as the app opens.
	before: () => void = () => {},
) {
	vi.useFakeTimers({ now: LIVE_START })
	resetWorld()
	forgetEverything()
	Object.assign(world.replies, replies)
	before()
	startClock()
	const withLibrary = createElement(LibraryProvider, {
		library,
		// biome-ignore lint/correctness/noChildrenProp: no JSX in this file
		children: createElement(App),
	})
	render(
		createElement(
			PreferencesProvider,
			// biome-ignore lint/correctness/noChildrenProp: no JSX in this file
			{ preferences: { ...defaults, ...preferences }, children: withLibrary },
		),
	)
	await wait(1)
}

export function closeApp() {
	cleanup()
	vi.useRealTimers()
}

const within = (selector: string) => {
	const el = document.querySelector<HTMLElement>(selector)
	if (!el) {
		throw new Error(`nothing on screen matches ${selector}`)
	}
	return el
}

export const bar = () => within(".bar")
export const barText = () => bar().textContent ?? ""

export async function click(target: HTMLElement) {
	await act(async () => {
		fireEvent.click(target)
	})
}

function buttonIn(root: HTMLElement, name: string | RegExp) {
	const found = [...root.querySelectorAll("button")].find((b) => {
		const label = b.getAttribute("aria-label") ?? b.textContent ?? ""
		return typeof name === "string" ? label.trim() === name : name.test(label)
	})
	if (!found) {
		throw new Error(`no button called ${name}`)
	}
	return found
}

/** Presses a button in the bar at the foot of the window. */
export const press = async (name: string | RegExp) => click(buttonIn(bar(), name))
/** Presses a button in the page above it. */
export const pressIn = async (name: string | RegExp) =>
	click(buttonIn(within("main.content"), name))
export const goTo = (name: string) => click(buttonIn(within("nav"), name))
export const pressAny = (name: string | RegExp) =>
	click(screen.getAllByRole("button", { name })[0])

export async function key(name: string, options: object = {}) {
	await act(async () => {
		fireEvent.keyDown(document.body, { key: name, ...options })
	})
}

export async function slide(label: string, value: number) {
	const input = bar().querySelector(`input[aria-label="${label}"]`)
	if (!input) {
		throw new Error(`no ${label} slider`)
	}
	await act(async () => {
		fireEvent.change(input, { target: { value: String(value) } })
	})
}

export async function main(name: string, ...args: unknown[]) {
	await act(async () => {
		fromMain(name, ...args)
	})
}

export async function setNetwork(up: boolean) {
	await act(async () => network(up))
}

/** Opens a show's page the way the main process does once it has loaded. */
export async function openShow(show: ReturnType<typeof recording>) {
	await main("opening-show", show.url)
	await main("open-show", show)
}

export async function playShow(show: ReturnType<typeof recording>) {
	await openShow(show)
	await pressIn("Play")
	await wait(2)
}
