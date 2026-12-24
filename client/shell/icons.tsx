import type { ReactNode } from "react"

function Icon(props: { children: ReactNode; size?: number }) {
	const { children, size = 15 } = props
	return (
		<svg
			width={size}
			height={size}
			viewBox="0 0 16 16"
			fill="none"
			stroke="currentColor"
			strokeWidth="1.3"
			aria-hidden="true"
		>
			{children}
		</svg>
	)
}

export const Heart = (props: { on: boolean }) => (
	<Icon>
		<path
			d="M8 13.4 3 8.3a3.1 3.1 0 0 1 4.4-4.4l.6.7.6-.7A3.1 3.1 0 0 1 13 8.3z"
			fill={props.on ? "currentColor" : "none"}
		/>
	</Icon>
)

export const Queue = (props: { on: boolean }) => (
	<Icon>
		<path d="M2 4h12M2 8h7M2 12h7" />
		{props.on ? (
			<path d="m10.5 11 1.7 1.7L15 9.5" />
		) : (
			<path d="M12.5 8.5v5M10 11h5" />
		)}
	</Icon>
)

export const Bookmark = () => (
	<Icon>
		<path d="M4 2.5h8v11L8 10.6l-4 2.9z" />
	</Icon>
)

export const KeepGoing = () => (
	<Icon>
		<path d="M8 8C6.6 6 5.5 5 4.2 5a3 3 0 0 0 0 6C5.5 11 6.6 10 8 8s2.5-3 3.8-3a3 3 0 0 1 0 6C10.5 11 9.4 10 8 8z" />
	</Icon>
)

export const Next = () => (
	<Icon>
		<path d="M4 3.5 10.5 8 4 12.5z" fill="currentColor" />
		<path d="M12.2 3.5v9" />
	</Icon>
)
