import classnames from "classnames"
import logo from "../../logos/nts.svg"
import css from "../shell.module.css"
import type { View } from "./shared"

type NavProps = {
	view: View
	onView: (view: View) => void
	hasArchive: boolean
	onHelp: () => void
}

export function Nav(props: NavProps) {
	const { view, onView, onHelp } = props

	const items: Array<{ id: View; label: string }> = [
		{ id: "live", label: "Live" },
		{ id: "explore", label: "Explore" },
		{ id: "mixtapes", label: "Mixtapes" },
		{ id: "schedule", label: "Schedule" },
		{ id: "search", label: "Search" },
		{ id: "history", label: "History" },
	]
	if (props.hasArchive) {
		items.push({ id: "archive", label: "Archive" })
	}

	return (
		<nav className={css.nav}>
			<div className={css.brand}>
				<img className={css.brandLogo} src={logo} alt="NTS" />
			</div>
			{items.map(function (item) {
				return (
					<button
						key={item.id}
						type="button"
						className={classnames(css.navItem, {
							[css.navItemActive]: view === item.id,
						})}
						aria-current={view === item.id ? "page" : undefined}
						onClick={() => onView(item.id)}
					>
						{item.label}
					</button>
				)
			})}
			<div className={css.navSpacer} />
			<button
				type="button"
				className={classnames(css.navItem, css.navItemSmall, {
					[css.navItemActive]: view === "settings",
				})}
				aria-current={view === "settings" ? "page" : undefined}
				onClick={() => onView("settings")}
			>
				Settings
			</button>
			<button
				type="button"
				className={classnames(css.navItem, css.navItemSmall)}
				onClick={onHelp}
			>
				Help
			</button>
		</nav>
	)
}
