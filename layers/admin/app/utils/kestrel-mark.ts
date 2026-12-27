/** The tilt every shape of the mark shares; the renderer applies it once, on a group around all shapes. */
export const MARK_TILT = 'rotate(-42 120 124)'

/** One filled shape of the mark: path data, its transform inside the tilted group, whether it fills even-odd, and which wing it is. */
export interface MarkPath {
  readonly d: string
  readonly transform?: string
  readonly evenOdd?: boolean
  readonly part?: 'wing-right' | 'wing-left'
}

/** Shapes of the Kestrel bird mark, drawn in `currentColor`, one per cut: 16 px, 24 px, and the standard cut from 32 px up. */
export const markCuts: Readonly<Record<'small' | 'medium' | 'standard', readonly MarkPath[]>> = {
  small: [
    { d: 'M120.0,114.0 L160.0,192.4 A88.0,88.0 0 0 1 80.0,192.4 Z', evenOdd: true },
    { d: 'M130.0,90.0 C150.0,69.0 198.0,60.0 237.0,98.0 C208.0,101.0 170.0,114.0 131.0,123.0 Z', part: 'wing-right' },
    { d: 'M110.0,90.0 C90.0,69.0 42.0,60.0 3.0,98.0 C32.0,101.0 70.0,114.0 109.0,123.0 Z', part: 'wing-left' },
    {
      d: 'M120,75 C130,77 135,90 134,102 C133,116 128,130 124,140 L116,140 C112,130 107,116 106,102 C105,90 110,77 120,75 Z',
    },
    {
      d: 'M63,184 C52,120 96,30 206,22 C300,15 386,80 386,170 C386,255 322,326 226,326 C162,326 112,300 96,262 C88,244 72,222 63,184 Z',
      transform: 'translate(120 63) rotate(24) scale(0.1084) translate(-223 -173)',
      evenOdd: true,
    },
    {
      d: 'M63,184 C52,198 40,226 38,254 C36,274 41,290 50,303 C53,292 56,280 64,270 C82,277 102,272 118,252 L140,230 Z',
      transform:
        'translate(120 63) rotate(24) scale(0.1084) translate(-223 -173) translate(63 184) scale(1.6) translate(-63 -184)',
    },
  ],
  medium: [
    {
      d: 'M120.0,114.0 L160.0,192.4 A88.0,88.0 0 0 1 80.0,192.4 Z M139.8,163.0 L146.4,179.3 A70.4,70.4 0 0 1 93.6,179.3 L100.2,163.0 A52.8,52.8 0 0 0 139.8,163.0 Z',
      evenOdd: true,
    },
    { d: 'M130.0,90.0 C150.0,69.0 198.0,62.0 237.0,98.0 C208.0,99.0 170.0,114.0 131.0,123.0 Z', part: 'wing-right' },
    { d: 'M110.0,90.0 C90.0,69.0 42.0,62.0 3.0,98.0 C32.0,99.0 70.0,114.0 109.0,123.0 Z', part: 'wing-left' },
    {
      d: 'M120,75 C130,77 135,90 134,102 C133,116 128,130 124,140 L116,140 C112,130 107,116 106,102 C105,90 110,77 120,75 Z',
    },
    {
      d: 'M63,184 C52,120 96,30 206,22 C300,15 386,80 386,170 C386,255 322,326 226,326 C162,326 112,300 96,262 C88,244 72,222 63,184 Z',
      transform: 'translate(120 64) rotate(24) scale(0.0991) translate(-223 -173)',
      evenOdd: true,
    },
    {
      d: 'M63,184 C52,198 40,226 38,254 C36,274 41,290 50,303 C53,292 56,280 64,270 C82,277 102,272 118,252 L140,230 Z',
      transform:
        'translate(120 64) rotate(24) scale(0.0991) translate(-223 -173) translate(63 184) scale(1.45) translate(-63 -184)',
    },
  ],
  standard: [
    {
      d: 'M120.0,114.0 L160.0,192.4 A88.0,88.0 0 0 1 80.0,192.4 Z M142.1,171.5 L146.2,182.2 A73.0,73.0 0 0 1 93.8,182.2 L97.9,171.5 A61.6,61.6 0 0 0 142.1,171.5 Z',
      evenOdd: true,
    },
    { d: 'M130.0,90.0 C150.0,73.0 198.0,68.0 237.0,98.0 C208.0,93.0 170.0,108.0 131.0,118.0 Z', part: 'wing-right' },
    { d: 'M110.0,90.0 C90.0,73.0 42.0,68.0 3.0,98.0 C32.0,93.0 70.0,108.0 109.0,118.0 Z', part: 'wing-left' },
    {
      d: 'M120,75 C130,77 135,90 134,102 C133,116 128,130 124,140 L116,140 C112,130 107,116 106,102 C105,90 110,77 120,75 Z',
    },
    {
      d: 'M63,184 C52,120 96,30 206,22 C300,15 386,80 386,170 C386,255 322,326 226,326 C162,326 112,300 96,262 C88,244 72,222 63,184 Z',
      transform: 'translate(120 65) rotate(24) scale(0.0867) translate(-223 -173)',
      evenOdd: true,
    },
    {
      d: 'M63,184 C52,198 40,226 38,254 C36,274 41,290 50,303 C53,292 56,280 64,270 C82,277 102,272 118,252 L140,230 Z',
      transform:
        'translate(120 65) rotate(24) scale(0.0867) translate(-223 -173) translate(63 184) scale(1.3) translate(-63 -184)',
    },
  ],
}

/** Viewbox shared by every cut of the mark. */
export const MARK_VIEWBOX = '9.5 18 192 192'

/** Cut of the mark that stays legible at a rendered size in pixels. */
export function markCut(size: number): keyof typeof markCuts {
  if (size < 20) return 'small'
  if (size < 32) return 'medium'
  return 'standard'
}
