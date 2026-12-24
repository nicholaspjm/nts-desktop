import { vi } from "vitest"

import { FakeHls, installFakes } from "./fakes"

vi.mock("hls.js", () => ({ default: FakeHls }))

// Has to happen before anything imports client/electron.ts, which looks for the
// bridge once, as it loads.
installFakes()
