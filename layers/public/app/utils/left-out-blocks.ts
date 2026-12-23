const KEY = 'kestrelLeftOut'

interface Rendering {
  payload: Record<string, unknown>
  isHydrating?: boolean
}

function listed(app: Rendering): unknown[] {
  const list = app.payload[KEY]
  return Array.isArray(list) ? list : []
}

/** Tells the browser that the server left out the block at `position`, so that it does not hydrate a block where none stands. */
export function noteLeftOut(app: Rendering, position: string): void {
  app.payload[KEY] = [...listed(app), position]
}

/** Whether the page being hydrated came without the block at `position`. */
export function wasLeftOut(app: Rendering, position: string): boolean {
  return app.isHydrating === true && listed(app).includes(position)
}
