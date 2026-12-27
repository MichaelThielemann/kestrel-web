const DOWNLOAD_BYTES = 48 * 1024 * 1024
const STEPS = 8
const STEP_MS = 140
const HOLD_MS = 600_000

const TEXTS: Record<string, { alt: (name: string) => string; description: (name: string) => string }> = {
  en: {
    alt: (name) => `Test suggestion: ${name}`,
    description: (name) => `A made-up description of ${name}. It reads like a real suggestion and is not one.`,
  },
  de: {
    alt: (name) => `Testvorschlag: ${name}`,
    description: (name) =>
      `Eine erfundene Beschreibung von ${name}. Sie liest sich wie ein echter Vorschlag und ist keiner.`,
  },
}

function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(new DOMException('aborted', 'AbortError'))
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    function onAbort() {
      clearTimeout(timer)
      reject(new DOMException('aborted', 'AbortError'))
    }
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

let downloaded = false

const LONG_TEXT =
  'A made-up description that runs on far longer than any editor would write, so the offer, the badge and the narrow layout can be judged with a text that wraps over many lines and still has to stay readable and reachable.'

/**
 * A stand-in provider for the playground: no model, canned texts after a simulated one-time download. A file whose
 * name holds `unusable`, `unsupported`, `storage`, `memory` or `broken` ends in the matching state; `unsized` reports
 * the download without a total, `hold-download` and `hold-write` stay in that stage until the editor cancels,
 * `several` also answers for the title and `long` answers with long texts.
 */
export default defineNuxtPlugin(() => {
  registerTextSuggestionProvider({
    id: 'playground-test',
    tool: 'Playground test provider',
    model: 'canned-texts-1',
    locales: ['en', 'de'],
    contentTypes: ['image/*'],
    fields: ['alt', 'title', 'description'],
    pendingDownload: () => (downloaded ? 0 : DOWNLOAD_BYTES),
    async suggest({ file, locale, signal, onProgress }) {
      if (!downloaded) {
        for (let step = 1; step <= STEPS; step++) {
          await wait(STEP_MS, signal)
          const loaded = Math.round((DOWNLOAD_BYTES / STEPS) * step)
          onProgress(
            file.filename.includes('unsized')
              ? { loaded, stage: 'download' }
              : { loaded, total: DOWNLOAD_BYTES, stage: 'download' },
          )
          if (step === 3 && file.filename.includes('hold-download')) await wait(HOLD_MS, signal)
        }
        downloaded = true
      }
      onProgress({ loaded: 0, stage: 'suggest' })
      await wait(file.filename.includes('hold-write') ? HOLD_MS : STEP_MS * 3, signal)
      for (const failure of ['unsupported', 'storage', 'memory'] as const) {
        if (file.filename.includes(failure)) throw new TextSuggestionError(failure)
      }
      if (file.filename.includes('broken')) throw new Error('the provider failed')
      if (file.filename.includes('unusable')) return {}
      const name = file.filename.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ')
      const texts = TEXTS[locale] ?? TEXTS.en
      const answer: Partial<Record<'alt' | 'title' | 'description', string>> = {
        alt: texts?.alt(name) ?? name,
        description: file.filename.includes('long') ? LONG_TEXT : (texts?.description(name) ?? name),
      }
      if (file.filename.includes('several')) answer.title = `${texts?.alt(name) ?? name} (title)`
      return answer
    },
  })
})
