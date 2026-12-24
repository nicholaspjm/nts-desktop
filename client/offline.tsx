import css from "./offline.module.css"

type Props = {
	hide: boolean
}

/**
 * A note, not a wall. This used to cover the whole app, while up to a minute of
 * audio was still in hand and most drops are over in a few seconds.
 */
export function Offline(props: Props) {
	if (props.hide) {
		return null
	}

	return (
		<div className={css.offline} role="status">
			You are offline. Playback picks up again when you reconnect.
		</div>
	)
}
