/** How long NTS gets to answer before the request counts as failed. */
export const FETCH_LIMIT = 20_000

/**
 * How long to wait before asking again: soon for the first minute, then once a
 * minute, so an outage at NTS is not met with a pile of requests.
 */
export function retryIn(failures: number): number {
	return failures < 4 ? 15_000 : 60_000
}
