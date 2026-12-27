import { expect, type Locator, type Page } from '@playwright/test'
import {
  probeInputField,
  type InputAnswer,
  type InputField,
  type InputObservation,
} from '@michaelthielemann/kestrel-contracts/testing/inputFields'
import { SAVE_BUTTON } from '../support/editor.ts'
import { idOf, isRecord, type Api, type Json } from '../support/api.ts'
import { enterText, hasKeys, leave, saysSo, shownIn, type InputWay } from './enter.ts'
import { expectedOf, probesFor, type TextEntry } from './entries.ts'
import type { FormId } from './form-files.ts'
import type { TextForm } from './forms.ts'
import type { InputPlace } from './kinds.ts'
import { chooseBlock, createBlocks, inputField, INPUTS, openBlock } from './site.ts'
import type { Write, WriteTap } from './tap.ts'

/** A field of the test site, one way to fill it, and what became of each text entered that way. */
export class TextRun {
  readonly field: InputField
  /** The texts to enter: the sample first, then every probe that is judged. */
  readonly texts: string[]
  private readonly answers = new Map<string, InputAnswer>()
  readonly place: InputPlace
  readonly name: string
  readonly entry: TextEntry
  readonly way: InputWay

  /** `part` names the control of the field that is meant, where the field has several. */
  constructor(place: InputPlace, name: string, entry: TextEntry, way: InputWay, part?: string) {
    this.place = place
    this.name = name
    this.entry = entry
    this.way = way
    const { kind, sample, maxLength } = entry
    this.field = {
      id: `${place} ${name}${part === undefined ? '' : ` ${part}`}, ${way}`,
      source: place,
      kind,
      required: false,
      types: ['string'],
      sample,
      ...(maxLength === undefined ? {} : { maxLength }),
      expected: expectedOf(entry, way),
    }
    const built = this.probes
      .map((probe) => probe.build(this.field))
      .flatMap((value) => ('value' in value ? [String(value.value)] : []))
    this.texts = [...new Set([sample, ...built])]
  }

  get probes(): ReturnType<typeof probesFor> {
    return probesFor(this.entry, this.way)
  }

  /** What the field has to say about `text` once it is left; undefined where it need not. */
  hintAt(text: string): RegExp | undefined {
    const named = this.probes.find((probe) => {
      const built = probe.build(this.field)
      return 'value' in built && String(built.value) === text
    })
    return named === undefined ? undefined : this.entry.hints?.[named.name]
  }

  refused(text: string): void {
    this.answers.set(text, { refused: true })
  }

  /** Notes what a request holds for an entered text. `shown` is what the control held before, `corrected` whether the field said that it changed the text. */
  sent(text: string, value: unknown, shown: string, corrected = false): void {
    const { entry, way } = this
    if (text === entry.sample && entry.read(value ?? null, text, way) !== text)
      throw new Error(`${this.field.id}: the request holds ${JSON.stringify(value)} instead of the sample`)
    const arrival = entry.rewrites
      ? {}
      : { arrived: { value: entry.readShown?.(shown, text, way) ?? shown, by: 'the browser' } }
    this.answers.set(text, { value: entry.read(value ?? null, text, way), corrected, ...arrival })
  }

  readonly answer = (text: unknown): InputAnswer => {
    const known = this.answers.get(String(text))
    if (known === undefined) throw new Error(`${this.field.id}: ${JSON.stringify(text)} was not entered`)
    return known
  }
}

/** The outcome of every probe of the runs, once their texts were entered. */
export async function observationsOf(runs: readonly TextRun[]): Promise<InputObservation[]> {
  const observations: InputObservation[] = []
  for (const run of runs) observations.push(...(await probeInputField(run.field, run.answer, { probes: run.probes })))
  return observations
}

interface Entered {
  run: TextRun
  text: string
  block: string | undefined
  shown: string
  corrected: boolean
}

async function fill(page: Page, run: TextRun, text: string, block?: string): Promise<Entered> {
  const field = inputField(page, run.place, run.name, block)
  if (run.entry.enter !== undefined) {
    await run.entry.enter(page, field, text)
    return { run, text, block, shown: text, corrected: false }
  }
  const control =
    run.entry.control === undefined
      ? field.locator('input:not([type=hidden]):visible, textarea:visible, .ProseMirror').first()
      : await run.entry.control(page, field)
  if (text === '') await enterText(page, control, 'typed', run.entry.sample)
  await enterText(page, control, text === '' ? 'typed' : run.way, text)
  const shown = await shownIn(control)
  const saidAtOnce = await saysSo(control)
  await leave(control)
  const corrected = saidAtOnce || (await saysSo(control))
  const hint = run.hintAt(text)
  if (hint !== undefined)
    await expect(field, `${run.field.id}: what the field says about ${JSON.stringify(text)}`).toContainText(hint)
  if (run.entry.control !== undefined) await page.keyboard.press('Escape')
  return { run, text, block, shown, corrected }
}

/** What an error at a field shows as: on the field, only on its control where the control judges the text itself, or on the counter of a text above its limit. */
export const ERROR_MARK = '[data-invalid="true"], [aria-invalid="true"], .ui-field__counter--warning'

/** The fields of the open block or entry that show an error, as `block name`, `row name` or `collection name`. */
export async function invalidIn(page: Page, block?: string): Promise<string[]> {
  return page
    .locator(block === undefined ? 'main' : `[data-history-panel="${block}"]`)
    .first()
    .evaluate(
      (panel, { inBlock, mark }) => {
        const found = [...panel.querySelectorAll(mark)].map((invalid) => {
          const field = invalid.closest('[data-field-key]')
          const row = field?.closest('.ui-repeater__row') ?? null
          return `${row === null ? (inBlock ? 'block' : 'collection') : 'row'} ${field?.getAttribute('data-field-key') ?? '?'}`
        })
        return [...new Set(found)]
      },
      { inBlock: block !== undefined, mark: ERROR_MARK },
    )
}

async function refuseInvalid(page: Page, entered: Entered[], block?: string): Promise<void> {
  for (const place of await invalidIn(page, block)) {
    const wrong = entered.find((one) => one.block === block && `${one.run.place} ${one.run.name}` === place)
    if (wrong === undefined)
      throw new Error(`${block ?? 'the entry'} shows an error at ${place}, where nothing was entered`)
    wrong.run.refused(wrong.text)
    entered.splice(entered.indexOf(wrong), 1)
    await fill(page, wrong.run, wrong.run.entry.sample, block)
    await page.keyboard.press('Tab')
  }
}

export const recordAt = (value: unknown, key: string | number): unknown =>
  Array.isArray(value) ? value[Number(key)] : isRecord(value) ? value[key] : undefined

function byField(runs: readonly TextRun[]): Array<Array<{ run: TextRun; text: string }>> {
  const queues = new Map<string, Array<{ run: TextRun; text: string }>>()
  for (const run of runs) {
    const key = `${run.place} ${run.name}`
    queues.set(key, [...(queues.get(key) ?? []), ...run.texts.map((text) => ({ run, text }))])
  }
  return [...queues.values()]
}

const BLOCKS_PER_PAGE = 24

/** Fills one block per text and field, saves each page once, and gives each run its answers from the requests. */
export async function runInBlocks(
  page: Page,
  api: Api,
  tap: WriteTap,
  slug: string,
  runs: readonly TextRun[],
): Promise<void> {
  const queues = byField(runs)
  const count = Math.max(...queues.map((queue) => queue.length))
  for (let from = 0; from < count; from += BLOCKS_PER_PAGE) {
    await runOnePage(
      page,
      api,
      tap,
      `${slug}-${from / BLOCKS_PER_PAGE}`,
      queues.map((queue) => queue.slice(from, from + BLOCKS_PER_PAGE)),
    )
  }
}

async function runOnePage(
  page: Page,
  api: Api,
  tap: WriteTap,
  slug: string,
  queues: ReturnType<typeof byField>,
): Promise<void> {
  const count = Math.max(...queues.map((queue) => queue.length))
  await openBlock(
    page,
    await createBlocks(
      api,
      slug,
      Array.from({ length: count }, (): Json => ({ rows: [{}] })),
    ),
  )
  const entered: Entered[] = []
  for (let index = 0; index < count; index++) {
    const block = `b${index}`
    await chooseBlock(page, block)
    for (const queue of queues) {
      const next = queue[index]
      if (next !== undefined) entered.push(await fill(page, next.run, next.text, block))
    }
  }
  const write = await saveValid(
    page,
    tap,
    page.locator('.block-tree__node--error, .block-tree__node--limit'),
    async (marks) => {
      for (const block of await marks.evaluateAll((nodes) =>
        nodes.map((node) => node.closest('[data-block-id]')?.getAttribute('data-block-id') ?? '?'),
      )) {
        await chooseBlock(page, block)
        await refuseInvalid(page, entered, block)
      }
    },
  )
  const blocks = recordAt(write.body, 'body')
  for (const { run, text, block, shown, corrected } of entered) {
    const props = recordAt(recordAt(blocks, Number(block?.slice(1))), 'props')
    run.sent(
      text,
      recordAt(run.place === 'row' ? recordAt(recordAt(props, 'rows'), 0) : props, run.name),
      shown,
      corrected,
    )
  }
}

/** Fills the fields of one collection entry per text, saves each entry once, and gives each run its answers from the requests. */
export async function runInCollection(
  page: Page,
  api: Api,
  tap: WriteTap,
  slug: string,
  runs: readonly TextRun[],
): Promise<void> {
  const queues = byField(runs)
  for (let index = 0; index < Math.max(...queues.map((queue) => queue.length)); index++) {
    await page.goto(`/admin/${INPUTS}/${idOf(await api.call('POST', `/${INPUTS}`, { slug: `${slug}-${index}` }))}`)
    const entered: Entered[] = []
    for (const queue of queues) {
      const next = queue[index]
      if (next !== undefined) entered.push(await fill(page, next.run, next.text))
    }
    const write = await saveValid(page, tap, page.locator('main').locator(ERROR_MARK), () =>
      refuseInvalid(page, entered),
    )
    for (const { run, text, shown, corrected } of entered)
      run.sent(text, recordAt(write.body, run.name), shown, corrected)
  }
}

/** Saves until the form sends. A form with `marks` of an error has refused: `correct` puts valid values into the marked fields, then it is saved again. A field may show its error only once the others are right. */
export async function saveValid(
  page: Page,
  tap: WriteTap,
  marks: Locator,
  correct: (marks: Locator) => Promise<void>,
): Promise<Write> {
  for (let round = 0; round < 4; round++) {
    const write = await tap.next(() => page.locator(SAVE_BUTTON).click(), marks)
    if (write !== undefined) return write
    if ((await marks.count()) === 0) throw new Error('the save sent nothing and showed no error at a field')
    await correct(marks)
    await expect(marks).toHaveCount(0)
  }
  throw new Error('the form still refuses although every field with an error was filled again')
}

/** Enters every probe into a form of its own, one at a time, leaves the field, and reads the text from the request. */
export async function runInForm(
  page: Page,
  api: Api,
  tap: WriteTap,
  id: FormId,
  form: TextForm,
): Promise<InputObservation[]> {
  const { kind, sample, probes, multiline } = form.entry
  const field: InputField = {
    id,
    source: 'form',
    kind,
    required: false,
    types: ['string'],
    sample,
    expected: expectedOf(form.entry, 'pasted'),
  }
  return probeInputField(
    field,
    async (value) => {
      const text = String(value)
      const control = await form.open(page, api)
      if (text === '') await enterText(page, control, 'typed', sample)
      await enterText(page, control, hasKeys(text, multiline === true) ? 'typed' : 'pasted', text)
      const shown = await shownIn(control)
      await page.keyboard.press('Tab')
      const arrival = { corrected: await saysSo(control), arrived: { value: shown, by: 'the browser' } }
      const button = form.button(page)
      if (await button.isDisabled()) return form.disabled === 'refused' ? { refused: true } : { value: '', ...arrival }
      const write = await tap.next(() => button.click(), page.locator(ERROR_MARK))
      if (write === undefined) return { refused: true }
      const sent = form.sent(write.body) ?? ''
      if (text === sample && sent !== sample)
        throw new Error(`the request to ${write.path} holds ${JSON.stringify(sent)} instead of the sample`)
      return { value: sent, ...arrival }
    },
    { probes, timeoutMs: 30_000 },
  )
}
