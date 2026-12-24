import { vi } from "vitest"

import { FakeHls, installFakes, mixcloud, soundcloud } from "./fakes"

vi.mock("hls.js", () => ({ default: FakeHls }))
vi.mock("~/client/lib/embeds", () => ({
	soundcloudPlayer: soundcloud,
	mixcloudPlayer: mixcloud,
}))

// Has to happen before anything imports client/electron.ts, which looks for the
// bridge once, as it loads.
installFakes()
