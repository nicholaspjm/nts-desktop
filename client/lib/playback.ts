import { useCallback, useMemo, useReducer } from "react"

import type { ShowInfo } from "~/app/show"
import type { SeekRequest } from "./seek"

export type PlayerStatus =
	| "idle"
	| "connecting"
	| "playing"
	| "reconnecting"
	| "failed"

/** Something with no end that plays through the app's own audio element. */
export type StreamSource =
	| { kind: "channel"; id: 1 | 2 }
	| { kind: "mixtape"; alias: string }

export type Source = StreamSource | { kind: "recording" }

export type Recording = {
	show: ShowInfo
	position: number
	// Zero until the embedded player has said how long the show is, which is what
	// the scrub bar keys off.
	duration: number
	seek: SeekRequest | null
	// Whether it can be heard, as opposed to having been asked for. The two
	// differ for the seconds an embedded player takes to start.
	audible: boolean
	// Goes up each time the show reaches its end or is given up on. A finished
	// Mixcloud player cannot be played again, so this asks for a new one.
	run: number
}

/**
 * Everything about what is playing, in one place.
 *
 * There is exactly one `current`, so two things cannot be asked to play at once.
 * Live radio and recordings used to be tracked separately and had to be kept in
 * step by hand, and most playback bugs were one of the two being forgotten.
 */
export type Playback = {
	// What Play and Stop act on. Outlives stopping, so Play picks it up again.
	current: Source | null
	// Whether it should be making sound.
	wanted: boolean
	// What the stream player reports about itself.
	stream: PlayerStatus
	// The recording in hand. Kept while live radio plays, so it can be gone back
	// to at the same place.
	recording: Recording | null
}

export type Action =
	| { type: "play-stream"; source: StreamSource }
	// `from` is where to start. Left out, a recording already in hand carries on
	// and any other starts at the top.
	| { type: "play-recording"; show: ShowInfo; from?: number }
	| { type: "stop" }
	| { type: "toggle" }
	| { type: "seek"; to: number }
	| { type: "stream-status"; status: PlayerStatus }
	| { type: "recording-started" }
	| { type: "recording-paused" }
	| { type: "recording-progress"; position: number }
	| { type: "recording-length"; duration: number }
	| { type: "recording-ended" }
	| { type: "recording-failed" }

export const initial: Playback = {
	current: null,
	wanted: false,
	stream: "idle",
	recording: null,
}

const CHANNEL_ONE: StreamSource = { kind: "channel", id: 1 }

/** Whether two shows are the same recording. A show with none matches nothing. */
export function sameRecording(
	a: ShowInfo | null | undefined,
	b: ShowInfo | null | undefined,
): boolean {
	return Boolean(a?.source?.url) && a?.source?.url === b?.source?.url
}

function silence(recording: Recording | null): Recording | null {
	return recording?.audible ? { ...recording, audible: false } : recording
}

/** Applies a change to the recording, or nothing at all if there is not one. */
function change(state: Playback, part: Partial<Recording>): Playback {
	if (!state.recording) {
		return state
	}
	return { ...state, recording: { ...state.recording, ...part } }
}

const isRecording = (state: Playback) => state.current?.kind === "recording"

export function reduce(state: Playback, action: Action): Playback {
	switch (action.type) {
		case "play-stream":
			return {
				...state,
				current: action.source,
				wanted: true,
				recording: silence(state.recording),
			}

		case "play-recording": {
			const { show, from } = action
			const next: Playback = {
				...state,
				current: { kind: "recording" },
				wanted: true,
			}
			if (sameRecording(show, state.recording?.show)) {
				return from === undefined ? next : reduce(next, { type: "seek", to: from })
			}
			return {
				...next,
				recording: {
					show,
					position: from ?? 0,
					duration: 0,
					seek: from ? { to: from, id: 1 } : null,
					audible: false,
					run: 0,
				},
			}
		}

		case "stop":
			if (!state.wanted) {
				return state
			}
			return { ...state, wanted: false, recording: silence(state.recording) }

		case "toggle":
			if (state.wanted) {
				return reduce(state, { type: "stop" })
			}
			return { ...state, current: state.current ?? CHANNEL_ONE, wanted: true }

		case "seek":
			// Moves the thumb straight away so the bar stays under the finger, and
			// records the request separately for the player to act on.
			return change(state, {
				position: action.to,
				seek: { to: action.to, id: (state.recording?.seek?.id ?? 0) + 1 },
			})

		case "stream-status":
			return state.stream === action.status
				? state
				: { ...state, stream: action.status }

		case "recording-length":
			return change(state, { duration: action.duration })

		case "recording-paused":
			return change(state, { audible: false })

		// A player can report in just after it has been told to stop. Taking that at
		// face value would show it as playing with nothing to be heard.
		case "recording-started":
			return state.wanted && isRecording(state)
				? change(state, { audible: true })
				: state

		// Progress is proof. The play event alone is not enough to trust: what the
		// position does says more than what the player says about itself.
		case "recording-progress": {
			const position = Math.round(action.position)
			const audible = state.wanted && isRecording(state)
			if (
				state.recording?.position === position &&
				state.recording.audible === audible
			) {
				return state
			}
			return change(state, { position, audible })
		}

		// Reaching the end is not a pause. Nothing asked for it, so the wish to play
		// has to be cleared here or the show goes on claiming to be playing.
		case "recording-ended":
			return {
				...change(state, {
					audible: false,
					position: 0,
					seek: null,
					run: (state.recording?.run ?? 0) + 1,
				}),
				wanted: isRecording(state) ? false : state.wanted,
			}

		// It never played, or stopped and will not go on. A new player is asked for,
		// so Play tries again properly, from the same place.
		case "recording-failed": {
			const { position = 0, run = 0 } = state.recording ?? {}
			return {
				...change(state, {
					audible: false,
					seek: position > 0 ? { to: position, id: 1 } : null,
					run: run + 1,
				}),
				wanted: isRecording(state) ? false : state.wanted,
			}
		}
	}
}

/** The stream that should be playing now, if it is one that should. */
export function activeStream(state: Playback): StreamSource | null {
	return state.wanted && state.current && state.current.kind !== "recording"
		? state.current
		: null
}

/** Whether a recording is what should be playing now. */
export function recordingWanted(state: Playback): boolean {
	return state.wanted && isRecording(state)
}

/** One vocabulary for both, so the dot and the label need not know which it is. */
export function statusOf(state: Playback): PlayerStatus {
	if (!recordingWanted(state)) {
		return state.stream
	}
	return state.recording?.audible ? "playing" : "connecting"
}

export function usePlayback() {
	const [state, dispatch] = useReducer(reduce, initial)

	// Stable, because the embedded players list these in their effect
	// dependencies. A new function every render tore them down and rebuilt them
	// continuously.
	const actions = useMemo(
		() => ({
			play: (source: StreamSource) => dispatch({ type: "play-stream", source }),
			playRecording: (show: ShowInfo, from?: number) =>
				dispatch({ type: "play-recording", show, from }),
			stop: () => dispatch({ type: "stop" }),
			toggle: () => dispatch({ type: "toggle" }),
			seek: (to: number) => dispatch({ type: "seek", to }),
			onStream: (status: PlayerStatus) =>
				dispatch({ type: "stream-status", status }),
			onPlay: () => dispatch({ type: "recording-started" }),
			onPause: () => dispatch({ type: "recording-paused" }),
			onEnd: () => dispatch({ type: "recording-ended" }),
			onFail: () => dispatch({ type: "recording-failed" }),
			onLength: (duration: number) =>
				dispatch({ type: "recording-length", duration }),
			onProgress: (position: number) =>
				dispatch({ type: "recording-progress", position }),
		}),
		[],
	)

	const active = useMemo(() => activeStream(state), [state])

	const toggleChannel = useCallback(
		function (id: 1 | 2) {
			if (active?.kind === "channel" && active.id === id) {
				actions.stop()
				return
			}
			actions.play({ kind: "channel", id })
		},
		[active, actions],
	)

	return {
		...actions,
		toggleChannel,
		// Held steady by the reducer returning the same source between changes.
		active,
		recording: state.recording,
		recordingWanted: recordingWanted(state),
		// Whether a recording is what the transport is on, playing or paused.
		onRecording: isRecording(state) && state.recording !== null,
		playing: state.wanted,
		status: statusOf(state),
		stream: state.stream,
	}
}
