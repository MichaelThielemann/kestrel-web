import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

interface Target {
  fullPath: string
}

const registered = vi.hoisted(() => ({
  leave: [] as ((to: Target) => unknown)[],
  update: [] as ((to: Target, from: Target) => unknown)[],
  settled: [] as ((to: Target, from: Target, failure?: unknown) => void)[],
  push: [] as string[],
  go: [] as number[],
  replace: [] as string[],
  router: undefined as ReturnType<typeof testRouter> | undefined,
  unload: [] as ((event: { preventDefault: () => void; returnValue?: string }) => void)[],
}))

vi.mock('vue-router', () => ({
  matchedRouteKey: 'matched-route',
  onBeforeRouteLeave: (guard: (to: Target) => unknown) => {
    registered.leave.push(guard)
  },
  onBeforeRouteUpdate: (guard: (to: Target, from: Target) => unknown) => {
    registered.update.push(guard)
  },
  useRouter: () => registered.router,
}))

function testRouter() {
  return {
    push: (path: string) => {
      registered.push.push(path)
      return Promise.resolve()
    },
    replace: (path: string) => {
      registered.replace.push(path)
      return Promise.resolve()
    },
    onError: () => () => {},
    resolve: (path: string) => ({ fullPath: path }),
    go: (steps: number) => {
      registered.go.push(steps)
    },
    afterEach: (hook: (to: Target, from: Target, failure?: unknown) => void) => {
      registered.settled.push(hook)
      return () => {}
    },
  }
}

let position = 3

async function load() {
  for (const list of [
    registered.leave,
    registered.update,
    registered.settled,
    registered.push,
    registered.go,
    registered.replace,
    registered.unload,
  ])
    list.length = 0
  registered.router = testRouter()
  vi.resetModules()
  const guard = await import('./useUnsavedGuard')
  const questions = await import('./useConfirmQuestion')
  const answer = async (yes: boolean) => {
    questions.answerQuestion(yes)
    await Promise.resolve()
    await Promise.resolve()
  }
  const account = await import('../utils/account-state')
  return { ...guard, ...questions, ...account, answer }
}

function navigate(path = '/next'): boolean {
  const passed = registered.leave.every((guard) => guard({ fullPath: path }) !== false)
  for (const hook of registered.settled)
    hook({ fullPath: path }, { fullPath: '/now' }, passed ? undefined : new Error('refused'))
  return passed
}

const question = () => ({ title: 'discard?', text: 'lost', confirm: 'discard' })

function leave(path = '/next'): unknown {
  const guard = registered.leave[0]
  if (!guard) throw new Error('no leave guard registered')
  return guard({ fullPath: path })
}

function update(path = '/next'): unknown {
  const guard = registered.update[0]
  if (!guard) throw new Error('no update guard registered')
  return guard({ fullPath: path }, { fullPath: '/now' })
}

function closeTab(): boolean {
  let warned = false
  for (const listener of registered.unload)
    listener({
      preventDefault: () => {
        warned = true
      },
    })
  return warned
}

beforeEach(() => {
  position = 3
  vi.stubGlobal('onUnmounted', () => {})
  vi.stubGlobal('inject', () => ({ value: {} }))
  vi.stubGlobal('onMounted', (hook: () => void) => hook())
  vi.stubGlobal('window', {
    history: {
      get state() {
        return { position }
      },
    },
    addEventListener: (_type: string, listener: (typeof registered.unload)[number]) => {
      registered.unload.push(listener)
    },
    removeEventListener: () => {},
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('useUnsavedGuard', () => {
  it('refuses the navigation at once, asks, and makes it again once confirmed', async () => {
    const { currentQuestion, answer, hasUnsavedChanges, useUnsavedGuard } = await load()
    useUnsavedGuard(() => true, question)

    expect(leave('/admin/pages')).toBe(false)
    expect(currentQuestion()?.question.title).toBe('discard?')
    expect(registered.push).toEqual([])

    await answer(true)

    expect(registered.push).toEqual(['/admin/pages'])
    expect(leave('/admin/pages')).toBeUndefined()
    expect(currentQuestion()).toBeNull()
    expect(hasUnsavedChanges()).toBe(false)
  })

  it('stays when the question is declined and asks again for the next navigation', async () => {
    const { currentQuestion, answer, hasUnsavedChanges, useUnsavedGuard } = await load()
    useUnsavedGuard(() => true, question)

    leave()
    await answer(false)

    expect(registered.push).toEqual([])
    expect(hasUnsavedChanges()).toBe(true)
    expect(leave()).toBe(false)
    expect(currentQuestion()).not.toBeNull()
  })

  it('keeps one question for several navigations and makes the latest', async () => {
    const { currentQuestion, answer, useUnsavedGuard } = await load()
    useUnsavedGuard(() => true, question)

    expect(leave('/first')).toBe(false)
    const number = currentQuestion()?.number
    expect(leave('/second')).toBe(false)
    expect(currentQuestion()?.number).toBe(number)

    await answer(true)

    expect(registered.push).toEqual(['/second'])
  })

  it('repeats a replacement as one, without a new history entry', async () => {
    const { answer, useUnsavedGuard } = await load()
    useUnsavedGuard(() => true, question)
    const router = registered.router!

    void router.replace('/next?page=2')
    leave('/next?page=2')
    await answer(true)

    expect(registered.replace).toEqual(['/next?page=2', '/next?page=2'])
    expect(registered.push).toEqual([])
  })

  it('pushes again what was pushed after a replacement', async () => {
    const { answer, useUnsavedGuard } = await load()
    useUnsavedGuard(() => true, question)
    const router = registered.router!

    void router.replace('/other')
    void router.push('/other')
    leave('/other')
    await answer(true)

    expect(registered.push).toEqual(['/other', '/other'])
    expect(registered.replace).toEqual(['/other'])
  })

  it('leaves an update alone that keeps the input, and asks for one that drops it', async () => {
    const { currentQuestion, useUnsavedGuard } = await load()
    useUnsavedGuard(() => true, question, { updateDrops: (to) => to.fullPath === '/gone' })

    expect(update('/kept')).toBeUndefined()
    expect(currentQuestion()).toBeNull()
    expect(update('/gone')).toBe(false)
    expect(currentQuestion()).not.toBeNull()
  })

  it('lets a return to the address still shown pass, which drops nothing', async () => {
    const { currentQuestion, hasUnsavedChanges, useUnsavedGuard } = await load()
    useUnsavedGuard(() => true, question)

    expect(update('/now')).toBeUndefined()
    expect(currentQuestion()).toBeNull()
    expect(hasUnsavedChanges()).toBe(true)
  })

  it('counts the input again as soon as a return cancels a confirmed leave', async () => {
    const { answer, hasUnsavedChanges, useUnsavedGuard } = await load()
    useUnsavedGuard(() => true, question)
    leave('/list')
    await answer(true)
    expect(leave('/list')).toBeUndefined()
    expect(hasUnsavedChanges()).toBe(false)

    expect(update('/now')).toBeUndefined()

    expect(hasUnsavedChanges()).toBe(true)
  })

  it('goes back in the history as far as the browser did, instead of adding an entry', async () => {
    const { answer, useUnsavedGuard } = await load()
    useUnsavedGuard(() => true, question)

    position = 1
    expect(leave('/before')).toBe(false)
    position = 3
    await answer(true)

    expect(registered.go).toEqual([-2])
    expect(registered.push).toEqual([])
  })

  it('counts the history from the last navigation that went through', async () => {
    const { answer, useUnsavedGuard } = await load()
    useUnsavedGuard(() => true, question)
    const settled = registered.settled[0]
    if (!settled) throw new Error('no navigation hook registered')

    position = 4
    settled({ fullPath: '/b' }, { fullPath: '/a' })
    position = 2
    settled({ fullPath: '/c' }, { fullPath: '/b' }, new Error('refused'))
    position = 3
    leave('/a')
    position = 4
    await answer(true)

    expect(registered.go).toEqual([-1])
  })

  it('refuses without replacing a question that is already open', async () => {
    const { askQuestion, currentQuestion, answer, useUnsavedGuard } = await load()
    useUnsavedGuard(() => true, question)
    const other = askQuestion({ title: 'other', text: '', confirm: '' })

    expect(leave()).toBe(false)
    expect(currentQuestion()?.question.title).toBe('other')
    await answer(true)

    await expect(other).resolves.toBe(true)
    expect(registered.push).toEqual([])
  })

  it('asks on a route update as it does on a leave', async () => {
    const { currentQuestion, answer, hasUnsavedChanges, useUnsavedGuard } = await load()
    useUnsavedGuard(() => true, question)

    expect(update('/same?locale=en')).toBe(false)
    expect(currentQuestion()).not.toBeNull()
    await answer(true)

    expect(registered.push).toEqual(['/same?locale=en'])
    expect(update('/same?locale=en')).toBeUndefined()
    expect(hasUnsavedChanges()).toBe(true)
  })

  it('lets the next navigation pass without asking after allowDiscard, and only that one', async () => {
    const { allowDiscard, currentQuestion, useUnsavedGuard } = await load()
    useUnsavedGuard(() => true, question)

    allowDiscard()
    expect(navigate()).toBe(true)
    expect(currentQuestion()).toBeNull()
    expect(leave()).toBe(false)
    expect(currentQuestion()).not.toBeNull()
  })

  it('lets the navigation that follows a confirmed discard pass, and only until it expires', async () => {
    vi.useFakeTimers()
    const { confirmDiscard, askQuestion, answerQuestion, currentQuestion, useUnsavedGuard } = await load()
    useUnsavedGuard(() => true, question)

    const first = confirmDiscard(() => askQuestion(question()))
    answerQuestion(true)
    await expect(first).resolves.toBe(true)
    expect(leave()).toBeUndefined()

    const second = confirmDiscard(() => askQuestion(question()))
    answerQuestion(true)
    await second
    vi.advanceTimersByTime(2001)
    expect(leave()).toBe(false)
    expect(currentQuestion()).not.toBeNull()
  })

  it('sets no bypass when the discard was declined', async () => {
    const { confirmDiscard, askQuestion, answerQuestion, useUnsavedGuard } = await load()
    useUnsavedGuard(() => true, question)

    const declined = confirmDiscard(() => askQuestion(question()))
    answerQuestion(false)

    await expect(declined).resolves.toBe(false)
    expect(leave()).toBe(false)
  })

  it('confirms a discard without asking and without a bypass when nothing is dirty', async () => {
    const { confirmDiscard, useUnsavedGuard } = await load()
    let dirty = false
    const ask = vi.fn(() => Promise.resolve(true))
    useUnsavedGuard(() => dirty, question)

    await expect(confirmDiscard(ask)).resolves.toBe(true)
    expect(ask).not.toHaveBeenCalled()

    dirty = true
    expect(leave()).toBe(false)
  })
})

describe('several guards on one page', () => {
  const named = (title: string) => () => ({ title, text: '', confirm: '' })

  it('lets the navigation it makes again pass a guard registered before it that has nothing to lose', async () => {
    const { currentQuestion, answer, useUnsavedGuard } = await load()
    useUnsavedGuard(() => false, named('clean'))
    useUnsavedGuard(() => true, named('dirty'))

    expect(navigate()).toBe(false)
    await answer(true)

    expect(navigate()).toBe(true)
    expect(currentQuestion()).toBeNull()
  })

  it('asks for each of two losses in turn and then lets the navigation through', async () => {
    const { currentQuestion, answer, useUnsavedGuard } = await load()
    useUnsavedGuard(() => true, named('first'))
    useUnsavedGuard(() => true, named('second'))

    expect(navigate()).toBe(false)
    expect(currentQuestion()?.question.title).toBe('first')
    await answer(true)
    expect(navigate()).toBe(false)
    expect(currentQuestion()?.question.title).toBe('second')
    await answer(true)

    expect(navigate()).toBe(true)
    expect(currentQuestion()).toBeNull()
  })

  it('takes back the yes to the first loss once a later one is declined', async () => {
    const { currentQuestion, answer, useUnsavedGuard } = await load()
    useUnsavedGuard(() => true, named('first'))
    useUnsavedGuard(() => true, named('second'))

    navigate()
    await answer(true)
    navigate()
    await answer(false)

    expect(navigate()).toBe(false)
    expect(currentQuestion()?.question.title).toBe('first')
  })

  it('keeps counting a form whose guard let pass a navigation that a later one refused', async () => {
    const { answer, hasUnsavedChanges, useUnsavedGuard } = await load()
    let second = true
    useUnsavedGuard(() => true, named('first'))
    useUnsavedGuard(() => second, named('second'))

    navigate()
    await answer(true)
    navigate()
    await answer(false)
    second = false

    expect(hasUnsavedChanges()).toBe(true)
  })
})

describe('closing the tab', () => {
  it('is warned about while a guard holds input, and not while it may pass', async () => {
    const { useUnsavedGuard } = await load()
    let dirty = false
    let free = false
    useUnsavedGuard(() => dirty, question, { skip: () => free })

    expect(closeTab()).toBe(false)
    dirty = true
    expect(closeTab()).toBe(true)
    free = true
    expect(closeTab()).toBe(false)
  })

  it('is not warned about while the page leaves for another account', async () => {
    const { startAccountLeave, useUnsavedGuard } = await load()
    useUnsavedGuard(() => true, question)

    startAccountLeave()

    expect(closeTab()).toBe(false)
  })
})

describe('confirmDiscard with a guard on the page', () => {
  it('hands over the question of the input that would be lost', async () => {
    const { confirmDiscard, useUnsavedGuard } = await load()
    useUnsavedGuard(() => false, question)
    useUnsavedGuard(
      () => true,
      () => ({ title: 'leave the export?', text: 'gone', confirm: 'leave' }),
    )
    let asked: string | undefined

    await confirmDiscard((own) => {
      asked = own.title
      return Promise.resolve(false)
    })

    expect(asked).toBe('leave the export?')
  })

  it('asks about each loss in turn and passes the navigation only after every yes', async () => {
    const { confirmDiscard, useUnsavedGuard } = await load()
    useUnsavedGuard(
      () => true,
      () => ({ ...question(), title: 'first' }),
    )
    useUnsavedGuard(
      () => true,
      () => ({ ...question(), title: 'second' }),
    )
    const asked: string[] = []

    await expect(
      confirmDiscard((own) => {
        asked.push(own.title)
        return Promise.resolve(asked.length === 1)
      }),
    ).resolves.toBe(false)
    expect(asked).toEqual(['first', 'second'])
    expect(leave()).toBe(false)

    await expect(
      confirmDiscard((own) => {
        asked.push(own.title)
        return Promise.resolve(true)
      }),
    ).resolves.toBe(true)
    expect(asked.slice(2)).toEqual(['first', 'second'])
    expect(leave()).toBeUndefined()
  })
})

describe('hasUnsavedChanges', () => {
  it('reports true while any registered form is dirty', async () => {
    const { hasUnsavedChanges, useUnsavedGuard } = await load()
    let dirty = false
    useUnsavedGuard(() => dirty, question)

    expect(hasUnsavedChanges()).toBe(false)
    dirty = true
    expect(hasUnsavedChanges()).toBe(true)
  })
})
