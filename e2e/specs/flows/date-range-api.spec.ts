import { type Api, type ApiAnswer, idOf, isRecord } from '../../support/api.ts'
import { expect, test } from '../../support/fixtures.ts'

const early = Date.UTC(2026, 10, 24, 8, 30)
const late = Date.UTC(2026, 10, 28, 17, 0)

function eventBody(slug: string, period: unknown, hours: unknown): Record<string, unknown> {
  return {
    locale: 'de',
    slug,
    title: slug,
    status: 'published',
    body: [{ id: 't1', type: 'event', props: { heading: 'Tag der offenen Tür', period, hours } }],
  }
}

function refusal(answer: ApiAnswer): { step: string; paths: string[] } {
  const problems =
    isRecord(answer.body.details) && Array.isArray(answer.body.details.problems) ? answer.body.details.problems : []
  const paths = problems.flatMap((problem) =>
    isRecord(problem) && typeof problem.path === 'string' ? [problem.path] : [],
  )
  return { step: typeof answer.body.step === 'string' ? answer.body.step : '', paths }
}

test.describe('a date range written straight to the API', () => {
  test('a collection field with an end before its start is refused and names the end', async ({
    adminApi,
  }: {
    adminApi: Api
  }) => {
    const refused = await adminApi.raw('POST', '/blog', {
      locale: 'de',
      slug: 'api-zeitraum-falsch',
      title: 'Zeitraum',
      status: 'published',
      period: { from: late, to: early },
    })
    expect(refused.status).toBe(400)
    expect(refusal(refused)).toEqual({ step: 'validate.check:blog.period', paths: ['/to'] })
  })

  test('a collection field with equal ends is accepted', async ({ adminApi }: { adminApi: Api }) => {
    const created = await adminApi.call('POST', '/blog', {
      locale: 'de',
      slug: 'api-zeitraum-gleich',
      title: 'Zeitraum',
      status: 'published',
      period: { from: early, to: early },
    })
    expect(created.period).toEqual({ from: early, to: early })
    const read = await adminApi.call('GET', `/blog/${idOf(created)}?locale=de`)
    expect(read.period).toEqual({ from: early, to: early })
  })

  test('a collection field in the time mode with an end before its start is refused', async ({
    adminApi,
  }: {
    adminApi: Api
  }) => {
    const refused = await adminApi.raw('POST', '/blog', {
      locale: 'de',
      slug: 'api-zeit-falsch',
      title: 'Zeit',
      status: 'published',
      hours: { from: '17:30', to: '09:00' },
    })
    expect(refused.status).toBe(400)
    expect(refusal(refused)).toEqual({ step: 'validate.check:blog.hours', paths: ['/to'] })
    const accepted = await adminApi.raw('POST', '/blog', {
      locale: 'de',
      slug: 'api-zeit-gleich',
      title: 'Zeit',
      status: 'published',
      hours: { from: '09:00', to: '09:00' },
    })
    expect(accepted.status).toBe(200)
  })

  test('a block prop with an end before its start is refused and names the end', async ({
    adminApi,
  }: {
    adminApi: Api
  }) => {
    const refused = await adminApi.raw(
      'POST',
      '/pages',
      eventBody('api-block-falsch', { from: late, to: early }, { from: '09:00', to: '17:30' }),
    )
    expect(refused.status).toBe(400)
    expect(refusal(refused).paths.map((path) => path.split('/').slice(-2).join('/'))).toEqual(['period/to'])
  })

  test('a block prop in the time mode with an end before its start is refused', async ({
    adminApi,
  }: {
    adminApi: Api
  }) => {
    const refused = await adminApi.raw(
      'POST',
      '/pages',
      eventBody('api-block-zeit-falsch', { from: early, to: late }, { from: '17:30', to: '09:00' }),
    )
    expect(refused.status).toBe(400)
    expect(refusal(refused).paths.map((path) => path.split('/').slice(-2).join('/'))).toEqual(['hours/to'])
  })

  test('a block prop with equal ends is accepted', async ({ adminApi }: { adminApi: Api }) => {
    const accepted = await adminApi.raw(
      'POST',
      '/pages',
      eventBody('api-block-gleich', { from: early, to: early }, { from: '09:00', to: '09:00' }),
    )
    expect(accepted.status).toBe(200)
  })
})
