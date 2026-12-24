import { useEffect, useRef, useState } from "react"
import type { ShowInfo } from "~/app/show"
import { type MixcloudPlayer, mixcloudPlayer } from "./lib/embeds"
import { PendingSeek, type SeekRequest } from "./lib/seek"

import css from "./mixcloud.module.css"

type Props = {
	show: ShowInfo | null
	playing: boolean
	onStop: () => void
	onEnd: () => void
	onPlay: () => void
	onProgress: (pos: number) => void
	onLoad: (dur: number) => void
	seek: SeekRequest | null
	volume?: number
}

// A drag fires onChange on every input event, so one drag is dozens of requests
// and only the last is the one meant. Waiting this long before acting collapses
// them into a single seek, which also stops the audio stuttering through every
// point dragged past.
const SEEK_SETTLE = 150

export function Mixcloud(props: Props) {
	const {
		show,
		playing,
		onStop,
		onEnd,
		onPlay,
		onProgress,
		onLoad,
		seek,
		volume = 1,
	} = props

	const ref = useRef<HTMLIFrameElement | null>(null)
	const [widget, setWidget] = useState<MixcloudPlayer | null>(null)

	const pending = useRef(new PendingSeek())
	const level = useRef(volume)
	level.current = volume

	useEffect(
		function () {
			if (!ref.current || !show) {
				return
			}

			const w = mixcloudPlayer(ref.current)

			let cancelled = false
			let known = false

			// The widget answers 0 until it has loaded the audio, so one question at
			// the start leaves the show with no length and the bar with nothing to
			// scrub. It is asked again on progress until there is a real answer.
			function measure() {
				w.getDuration().then(function (duration) {
					// Switching shows builds a new widget while this is still out, and
					// a late answer would give the new show the old one's length.
					if (cancelled || known || !(duration > 0)) {
						return
					}
					known = true
					onLoad(duration)
				})
			}

			function progress(pos: number) {
				if (!known) {
					measure()
				}
				const early = pending.current.waiting
				if (!pending.current.trust(pos)) {
					return
				}
				if (early) {
					w.setVolume(level.current)
				}
				onProgress(pos)
			}

			function start() {
				const to = pending.current.start()
				if (to !== null) {
					// Silent until it has jumped, or the opening seconds are heard first.
					w.setVolume(0)
					w.seek(to)
				}
				onPlay()
			}

			w.on("play", start)
			w.on("pause", onStop)
			w.on("ended", onEnd)
			w.on("progress", progress)
			w.ready.then(function () {
				if (!cancelled) {
					measure()
					setWidget(w)
				}
			})

			return function () {
				cancelled = true
				w.close()
			}
		},
		[show, onLoad, onPlay, onStop, onEnd, onProgress],
	)

	// As in soundcloud.tsx: only a request from the user seeks. Watching the
	// playback position meant the widget's own progress was fed back to it.
	useEffect(
		function () {
			if (!seek || pending.current.hold(seek.to) || !widget) {
				return
			}

			const timer = setTimeout(function () {
				widget.seek(seek.to)
			}, SEEK_SETTLE)

			return function () {
				clearTimeout(timer)
			}
		},
		[seek, widget],
	)

	useEffect(
		function () {
			if (playing && show) {
				widget?.play()
				return
			}

			widget?.pause()
		},
		[playing, widget, show],
	)

	useEffect(
		function () {
			widget?.setVolume(volume)
		},
		[volume, widget],
	)

	if (!show?.source) {
		return null
	}

	const feed = encodeURIComponent(key(show.source.url))
	return (
		<iframe
			ref={ref}
			src={`https://www.mixcloud.com/widget/iframe/?hide_cover=1&mini=1&feed=${feed}`}
			// As in soundcloud.tsx: speaker-selection to allow the routing, microphone
			// to make the device names readable, capture refused in the main process.
			// The widget URL redirects to player-widget.mixcloud.com, and a permission
			// delegated only to the src origin is dropped on the way, so the
			// destination is named too or the routing silently does nothing.
			allow="autoplay 'src' https://player-widget.mixcloud.com; speaker-selection 'src' https://player-widget.mixcloud.com; microphone 'src' https://player-widget.mixcloud.com"
			className={css.rendered}
			tabIndex={-1}
			aria-hidden
		/>
	)
}

function key(url: string) {
	return url.replace(/^https:\/\/www\.mixcloud\.com/, "")
}
