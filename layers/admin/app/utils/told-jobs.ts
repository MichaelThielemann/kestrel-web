const KEY = 'kestrel-bulk-corrections-told'
const REMEMBERED = 50

function told(): string[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(stored) ? stored.filter((entry) => typeof entry === 'string') : []
  } catch {
    return []
  }
}

/** Whether this browser has said already what the run `run` of a job corrected. */
export const wasTold = (run: string): boolean => told().includes(run)

/** Holds over a reload that it has been said; without storage it is said again. */
export function rememberTold(run: string): void {
  try {
    localStorage.setItem(KEY, JSON.stringify([...told().filter((entry) => entry !== run), run].slice(-REMEMBERED)))
  } catch {
    return
  }
}
