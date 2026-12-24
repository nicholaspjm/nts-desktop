import {
	type PropsWithChildren,
	createContext,
	useCallback,
	useContext,
	useMemo,
	useRef,
	useState,
} from "react"

import { type Library, clean } from "~/lib/library"
import { electron } from "../electron"

type Value = {
	library: Library
	updateLibrary: (change: (library: Library) => Library) => void
}

const context = createContext<Value | null>(null)

export function LibraryProvider(props: PropsWithChildren<{ library: unknown }>) {
	const [library, setLibrary] = useState<Library>(() => clean(props.library))
	// The newest version, so two changes in a row build on each other instead of
	// both starting from what was last drawn.
	const latest = useRef(library)

	const updateLibrary = useCallback(function (change: (lib: Library) => Library) {
		const next = change(latest.current)
		if (next === latest.current) {
			return
		}
		latest.current = next
		setLibrary(next)
		electron.send("library-save", next)
	}, [])

	const value = useMemo(() => ({ library, updateLibrary }), [library, updateLibrary])
	return <context.Provider value={value}>{props.children}</context.Provider>
}

export function useLibrary(): Value {
	const value = useContext(context)
	if (!value) {
		throw new Error("useLibrary must be used within a LibraryProvider")
	}
	return value
}
