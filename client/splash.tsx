import classnames from "classnames"

import logo from "../logos/splash.svg"
import css from "./splash.module.css"

type Props = {
	hide: boolean
}

export function Splash(props: Props) {
	const { hide } = props

	return (
		<div className={classnames(css.splash, hide && css.hide)}>
			<img className={css.logo} src={logo} alt="" />
		</div>
	)
}
