import { useEffect, useRef } from "react"

import type { FollowedShow } from "~/lib/library"
import { electron } from "../electron"
import type { Info } from "./live"

/**
 * Says when a followed show comes on air.
 *
 * Only when it does: opening the app part way through one is not news, because
 * the front page already shows it. Unless nobody can see the front page, as when
 * the app started with the computer.
 */
export function useFollowAlerts(
	live: Info | null,
	shows: FollowedShow[],
	enabled: boolean,
	listeningTo: 1 | 2 | null,
	shown: boolean,
): void {
	const seen = useRef<Record<1 | 2, string | null>>({ 1: null, 2: null })
	const latest = useRef({ shows, enabled, listeningTo, shown })
	latest.current = { shows, enabled, listeningTo, shown }

	useEffect(
		function () {
			if (!live) {
				return
			}
			for (const channel of [1, 2] as const) {
				const now = (channel === 1 ? live.channel1 : live.channel2)?.now
				if (!now) {
					continue
				}
				const key = `${now.showAlias} ${now.starts.toISOString()}`
				const before = seen.current[channel]
				if (before === key) {
					continue
				}
				seen.current[channel] = key

				const { shows, enabled, listeningTo, shown } = latest.current
				const news = before !== null || !shown
				if (
					enabled &&
					news &&
					listeningTo !== channel &&
					shows.some((s) => s.alias === now.showAlias)
				) {
					electron.send("follow-alert", { name: now.name, channel })
				}
			}
		},
		[live],
	)
}
