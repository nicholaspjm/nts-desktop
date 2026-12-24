/**
 * A seek the user asked for.
 *
 * Deliberately not the same value as the playback position. Those were one
 * piece of state, written both by the scrub bar and by the players reporting
 * where they had got to, and the players seeked whenever it changed. So a
 * progress report was indistinguishable from a request to move, and a player
 * fed its own position back to itself as a seek: dragging to 40:00 landed at
 * 1:35, because a progress event still in flight arrived after the seek and
 * dragged it back.
 *
 * `id` is what makes two requests to the same second count as two, so seeking
 * back to where you already are still works.
 */
export type SeekRequest = {
	to: number
	id: number
}

/**
 * Holds a seek back until a player can act on it.
 *
 * Neither embedded player moves until it has started, so a show picked up part
 * way through has to begin at the top and jump. Until the jump has landed the
 * player still reports the top, and passing that on would send the bar back to
 * zero and forget the place being resumed.
 */
export class PendingSeek {
	private started = false
	private target: number | null = null
	private until = 0

	/** Whether to hold on to this one. False means the player can take it now. */
	hold(to: number): boolean {
		if (!this.started) {
			this.target = to
		}
		return !this.started
	}

	get waiting(): boolean {
		return this.target !== null
	}

	/** Called whenever the player starts. Gives back where to jump to, once. */
	start(): number | null {
		if (this.started) {
			return null
		}
		this.started = true
		this.until = Date.now() + LANDING
		return this.target
	}

	/** Whether a reported position can be believed. */
	trust(position: number): boolean {
		if (this.target === null) {
			return true
		}
		if (Math.abs(position - this.target) > CLOSE && Date.now() < this.until) {
			return false
		}
		if (!this.started) {
			return false
		}
		this.target = null
		return true
	}
}

const LANDING = 8_000
const CLOSE = 10
