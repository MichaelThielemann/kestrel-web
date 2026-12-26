/** How many decimals the number `value` has. */
export function decimalsOf(value: number): number {
  const [mantissa = '', exponent = '0'] = String(value).split('e')
  return Math.min(100, Math.max(0, (mantissa.split('.')[1]?.length ?? 0) - Number(exponent)))
}

export interface StepBounds {
  min?: number
  max?: number
  step?: number | 'any'
}

/** The value an arrow key leads to, as on a native number input: on the grid of the step and within the bounds, never against its direction. */
export function arrowStep(value: number | null, direction: 1 | -1, { min, max, step }: StepBounds): number | null {
  const size = typeof step === 'number' && step > 0 ? step : 1
  const from = value ?? 0
  const base = min ?? 0
  const steps = (from - base) / size
  const onGrid = typeof step !== 'number' || Math.abs(steps - Math.round(steps)) < 1e-9
  let next = onGrid ? from + direction * size : base + (direction > 0 ? Math.ceil(steps) : Math.floor(steps)) * size
  next = Number(next.toFixed(Math.max(decimalsOf(size), decimalsOf(from), decimalsOf(base))))
  if (min !== undefined && next < min) next = min
  if (max !== undefined && next > max) next = max
  const against = value !== null && (direction > 0 ? next < value : next > value)
  return against || Math.abs(next) > Number.MAX_SAFE_INTEGER ? value : next
}
