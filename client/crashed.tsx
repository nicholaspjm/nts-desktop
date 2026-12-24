import { Component, type PropsWithChildren } from "react"

import css from "./crashed.module.css"
import { electron } from "./electron"
import { reportProblem } from "./lib/usage"

/** Shown in place of a blank window when drawing the interface fails. */
export class Crashed extends Component<PropsWithChildren, { crashed: boolean }> {
	state = { crashed: false }

	static getDerivedStateFromError() {
		return { crashed: true }
	}

	componentDidCatch(error: unknown) {
		reportProblem("renderer", error)
	}

	render() {
		if (!this.state.crashed) {
			return this.props.children
		}
		return (
			<div className={css.crashed}>
				<p>Something went wrong, and the radio stopped.</p>
				<button type="button" onClick={() => electron.send("reload")}>
					Reload
				</button>
			</div>
		)
	}
}
