import { vi } from 'vitest'

/** Records the delays `kind` is asked for, of handlers named `handler` alone when one is given, until the returned function reads them and lifts the spy. */
export function spyOnTimer(kind: 'setTimeout' | 'setInterval', handler?: string): () => unknown[] {
  const spy = vi.spyOn(globalThis, kind)
  return () => {
    const calls = spy.mock.calls.filter(([run]) => handler === undefined || (typeof run === 'function' && run.name === handler))
    spy.mockRestore()
    return calls.map((call) => call[1])
  }
}
