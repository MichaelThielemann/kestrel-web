import { vi } from "vitest";

const DEFAULT_TIMEOUT_MS = 20_000;
const waitFor = vi.waitFor.bind(vi);

vi.waitFor = (callback, options) => waitFor(callback, typeof options === "number" ? options : { timeout: DEFAULT_TIMEOUT_MS, ...options });
