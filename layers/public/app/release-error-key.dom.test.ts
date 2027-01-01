import { describe, expect, it } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import { releaseErrorKey } from './release-error-key'

async function changeKey(app: Parameters<typeof releaseErrorKey>[0]): Promise<void> {
  const key = ref('first')
  const scope = effectScope()
  scope.run(() => releaseErrorKey(app, key))
  key.value = 'second'
  scope.stop()
  await nextTick()
  await nextTick()
  await nextTick()
}

describe('releaseErrorKey', () => {
  it('removes the entry of a key that has no data any more and keeps that of a used one', async () => {
    const app = { _asyncData: { second: {} }, payload: { _errors: { first: undefined, second: undefined } } }

    await changeKey(app)

    expect(Object.keys(app.payload._errors)).toEqual(['second'])
  })

  it('leaves an app alone that keeps no list of the keys in use', async () => {
    const app = { payload: { _errors: { first: undefined } } }

    await changeKey(app)

    expect(Object.keys(app.payload._errors)).toEqual(['first'])
  })

  it('does nothing in an app that keeps no errors', async () => {
    const app = { _asyncData: {}, payload: {} }

    await changeKey(app)

    expect(app.payload).toEqual({})
  })
})
