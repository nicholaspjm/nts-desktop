import { useCallback, useReducer } from "react"

/** The places the sidebar goes to. */
export type Section =
	| "live"
	| "explore"
	| "mixtapes"
	| "schedule"
	| "search"
	| "library"
	| "settings"

export type LibraryTab = "favourites" | "queue" | "moments" | "history"

export type Page =
	| { view: Exclude<Section, "library"> }
	| { view: "library"; tab: LibraryTab }
	| { view: "episode"; url: string }
	| { view: "show"; alias: string }

type State = { page: Page; behind: Page[] }

type Action =
	| { type: "open"; page: Page }
	| { type: "jump"; page: Page }
	| { type: "back" }

const same = (a: Page, b: Page) => JSON.stringify(a) === JSON.stringify(b)

// Further back than anyone walks, and enough to stop it growing all day.
const DEPTH = 30

const START: State = { page: { view: "live" }, behind: [] }

export function reducePages(state: State, action: Action): State {
	if (action.type === "back") {
		const page = state.behind.at(-1)
		return page ? { page, behind: state.behind.slice(0, -1) } : START
	}
	if (same(state.page, action.page)) {
		return state
	}
	// The sidebar starts afresh. Opening something from a page remembers it, so
	// the way back is the way in, however many shows deep.
	return {
		page: action.page,
		behind:
			action.type === "jump" ? [] : [...state.behind, state.page].slice(-DEPTH),
	}
}

export function usePages() {
	const [state, dispatch] = useReducer(reducePages, START)
	return {
		page: state.page,
		previous: state.behind.at(-1) ?? null,
		open: useCallback((page: Page) => dispatch({ type: "open", page }), []),
		jump: useCallback((page: Page) => dispatch({ type: "jump", page }), []),
		back: useCallback(() => dispatch({ type: "back" }), []),
	}
}

const LABELS: Record<Page["view"], string> = {
	live: "Live",
	explore: "Explore",
	mixtapes: "Mixtapes",
	schedule: "Schedule",
	search: "Search",
	library: "Library",
	settings: "Settings",
	episode: "Previous show",
	show: "All episodes",
}

/** What the back link says. */
export const backLabel = (previous: Page | null) =>
	previous ? LABELS[previous.view] : "Live"
