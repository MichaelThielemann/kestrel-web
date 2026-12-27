import { type Api, type ApiAnswer, isRecord } from '../../support/api.ts'
import { expect, test } from '../../support/fixtures.ts'

function eventBody(slug: string, props: Record<string, unknown>): Record<string, unknown> {
  return {
    locale: 'de',
    slug,
    title: slug,
    status: 'published',
    body: [
      {
        id: 't1',
        type: 'event',
        props: {
          heading: 'Sommerfest',
          period: { from: Date.UTC(2026, 6, 1, 17, 0), to: Date.UTC(2026, 6, 1, 22, 0) },
          ...props,
        },
      },
    ],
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

test.describe('a time of day and a time zone written straight to the API', () => {
  test('a collection field refuses a time that is no time of day and names the field', async ({
    adminApi,
  }: {
    adminApi: Api
  }) => {
    for (const doors of ['25:00', '9:30', '19:30:00']) {
      const refused = await adminApi.raw('POST', '/blog', {
        locale: 'de',
        slug: 'api-einlass-falsch',
        title: 'Einlass',
        status: 'published',
        doors,
      })
      expect(refused.status, doors).toBe(400)
      expect(refusal(refused).step, doors).toBe('validate.check:blog.doors')
    }
    const accepted = await adminApi.raw('POST', '/blog', {
      locale: 'de',
      slug: 'api-einlass',
      title: 'Einlass',
      status: 'published',
      doors: '19:30',
    })
    expect(accepted.status).toBe(200)
  })

  test('a collection field refuses an unknown time zone and an offset, and takes an IANA name', async ({
    adminApi,
  }: {
    adminApi: Api
  }) => {
    for (const zone of ['Mars/Olympus_Mons', '+02:00', '']) {
      const refused = await adminApi.raw('POST', '/blog', {
        locale: 'de',
        slug: 'api-zone-falsch',
        title: 'Zone',
        status: 'published',
        zone,
      })
      expect(refused.status, zone).toBe(400)
      expect(refusal(refused).step, zone).toBe('validate.check:blog.zone')
    }
    const accepted = await adminApi.raw('POST', '/blog', {
      locale: 'de',
      slug: 'api-zone',
      title: 'Zone',
      status: 'published',
      zone: 'Asia/Tokyo',
    })
    expect(accepted.status).toBe(200)
  })

  test('a block prop refuses the same values and names the prop', async ({ adminApi }: { adminApi: Api }) => {
    const time = await adminApi.raw('POST', '/pages', eventBody('api-block-einlass-falsch', { doors: '25:00' }))
    expect(time.status).toBe(400)
    expect(refusal(time).paths.some((path) => path.endsWith('/doors'))).toBe(true)
    const zone = await adminApi.raw('POST', '/pages', eventBody('api-block-zone-falsch', { zone: 'Mars/Olympus_Mons' }))
    expect(zone.status).toBe(400)
    expect(refusal(zone).paths.some((path) => path.endsWith('/zone'))).toBe(true)
    const accepted = await adminApi.raw(
      'POST',
      '/pages',
      eventBody('api-block-zeit', { doors: '19:30', zone: 'Asia/Tokyo' }),
    )
    expect(accepted.status).toBe(200)
  })
})
