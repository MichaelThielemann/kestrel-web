import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const APP = fileURLToPath(new URL('../../', import.meta.url))
const TOKEN_FILE = '_tokens.scss'
const HEX = /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})(?![\w-])/gi
const COLOUR_FUNCTION = /(?<![\w-])(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/gi
const NAMED = new Set(
  'aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen'.split(
    ' ',
  ),
)
const COLOUR_PROPERTY =
  /(?:^|[;{\s])((?:-webkit-)?(?:color|background(?:-color)?|border(?:-[a-z-]+)?|outline(?:-color)?|fill|stroke|box-shadow|text-shadow|caret-color|accent-color|text-decoration(?:-color)?|column-rule(?:-color)?|stop-color|flood-color|lighting-color|text-fill-color|text-stroke(?:-color)?))\s*:\s*([^;{}]+)/gi
const COLOUR_ATTRIBUTE = /\s(?:fill|stroke|color|stop-color|flood-color|lighting-color|style)\s*=\s*("[^"]*"|'[^']*')/gi

function files(extensions: string[]): string[] {
  return readdirSync(APP, { recursive: true, encoding: 'utf8' })
    .filter((name) => extensions.some((extension) => name.endsWith(extension)))
    .filter((name) => !name.endsWith(TOKEN_FILE))
    .map((name) => join(APP, name))
}

function withoutComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')
}

function hexInStyles(css: string): string[] {
  const clean = withoutComments(css)
  const named = [...clean.matchAll(COLOUR_PROPERTY)].flatMap((match) => {
    const value = (match[2] ?? '').replace(/var\([^()]*(?:\([^()]*\)[^()]*)*\)/g, '')
    return (value.match(/[a-z]+/gi) ?? []).filter((word) => NAMED.has(word.toLowerCase()))
  })
  return [
    ...[...clean.matchAll(HEX)].map((match) => match[0]),
    ...[...clean.matchAll(COLOUR_FUNCTION)].map((match) => match[0]),
    ...named,
  ]
}

function hexInTemplate(template: string): string[] {
  return [...template.matchAll(COLOUR_ATTRIBUTE)].flatMap((match) => {
    const value = (match[1] ?? '').slice(1, -1)
    const named = (match[0].trimStart().startsWith('style') ? [] : (value.match(/[a-z]+/gi) ?? [])).filter((word) =>
      NAMED.has(word.toLowerCase()),
    )
    return [
      ...[...value.matchAll(HEX)].map((hex) => hex[0]),
      ...[...value.matchAll(COLOUR_FUNCTION)].map((fn) => fn[0]),
      ...named,
      ...hexInStyles(match[0].trimStart().startsWith('style') ? value : ''),
    ]
  })
}

function offenders(): string[] {
  const out: string[] = []
  for (const file of files(['.scss', '.css'])) {
    for (const hex of hexInStyles(readFileSync(file, 'utf8'))) out.push(`${relative(APP, file)}: ${hex}`)
  }
  for (const file of files(['.vue'])) {
    const source = readFileSync(file, 'utf8')
    const styles = [...source.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((match) => match[1] ?? '').join('\n')
    const template = /<template>([\s\S]*)<\/template>/.exec(source)?.[1] ?? ''
    for (const hex of [...hexInStyles(styles), ...hexInTemplate(template)]) out.push(`${relative(APP, file)}: ${hex}`)
  }
  return out
}

describe('admin colours', () => {
  it('finds a hex colour in a declaration and in a colour attribute', () => {
    expect(hexInStyles('.a { color: #1c2128; border: 1px solid #FFF; }')).toEqual(['#1c2128', '#FFF'])
    expect(hexInTemplate('<rect fill="#000" /><path stroke=\'#abcdef80\' />')).toEqual(['#000', '#abcdef80'])
  })

  it('finds a colour name and a colour function outside the token file', () => {
    expect(hexInStyles('.a { fill: white; border: 1px solid rgb(0 0 0 / 0.2); white-space: nowrap; }')).toEqual([
      'rgb(',
      'white',
    ])
    expect(hexInTemplate('<rect fill="black" /><path stroke="hsl(0 0% 0%)" />')).toEqual(['black', 'hsl('])
    expect(
      hexInStyles('.a { color: var(--k-text); background: color-mix(in srgb, var(--k-accent) 60%, transparent); }'),
    ).toEqual([])
  })

  it('ignores interpolation, comments and fragment links', () => {
    expect(hexInStyles('#{$root} .a { color: var(--k-text); } /* #fff */')).toEqual([])
    expect(hexInTemplate('<a href="#add">x</a><template #default />')).toEqual([])
  })

  it('names colours only through the token set, never as hex values, colour names or colour functions', () => {
    expect(offenders()).toEqual([])
  })
})
