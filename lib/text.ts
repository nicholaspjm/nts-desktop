const NAMED: Record<string, string> = {
	amp: "&",
	lt: "<",
	gt: ">",
	quot: '"',
	apos: "'",
	nbsp: " ",
}

/**
 * Turns HTML entities back into the characters they stand for.
 *
 * NTS escapes the titles in its schedule, so "Rich & Johnny's" arrives as
 * "Rich &amp; Johnny&#039;s". The result is only ever used as text.
 */
export function decodeEntities(value: string): string {
	return value.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, function (whole, body: string) {
		if (body[0] !== "#") {
			return NAMED[body.toLowerCase()] ?? whole
		}
		const hex = body[1] === "x" || body[1] === "X"
		const code = Number.parseInt(body.slice(hex ? 2 : 1), hex ? 16 : 10)
		return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole
	})
}
