import { describe, expect, it } from 'vitest'
import { definePreset } from '#kestrel/pipelines'
import type { CollectionModel } from '#kestrel/pipelines'
import {
  contentCollections,
  projectStatusFilter,
  statusFilterFailure,
  statusFilterProblems,
  unknownUnfilteredPipelines,
  type PipelineShape,
} from './status-filter'

const baseModules = [
  { use: '@michaelthielemann/kestrel-content-default' },
  { use: '@michaelthielemann/kestrel-events-inmemory' },
  { use: '@michaelthielemann/kestrel-ratelimit-memory' },
  { use: '@michaelthielemann/kestrel-events-direct' },
]

const news: Record<string, CollectionModel> = {
  news: { kind: 'multi', fields: { title: { type: 'text' }, status: { type: 'enum', options: ['entwurf', 'live'] } } },
}

const workflowUi = { news: { workflow: { field: 'status', live: 'live', draft: 'entwurf' } } }

type PresetUi = NonNullable<Parameters<typeof definePreset>[0]['collectionsUi']>

function shapes(collections: Record<string, CollectionModel>, collectionsUi?: PresetUi): PipelineShape[] {
  const preset = definePreset({
    modules: baseModules,
    features: [],
    collections,
    ...(collectionsUi ? { collectionsUi } : {}),
  })
  return preset.pipelines.map((pipeline) => ({ name: pipeline.name, steps: pipeline.steps }))
}

describe('contentCollections', () => {
  it('reads the kind and fields of every declared type', () => {
    expect(contentCollections({ types: { news: { kind: 'multi', fields: { title: {} } } } })).toEqual({
      news: { kind: 'multi', fields: { title: {} } },
    })
  })

  it('treats anything but an explicit single as multi', () => {
    expect(contentCollections({ types: { a: { kind: 'single', fields: {} }, b: { fields: {} } } })).toEqual({
      a: { kind: 'single', fields: {} },
      b: { kind: 'multi', fields: {} },
    })
  })

  it('answers with nothing for a config that declares no types', () => {
    expect(contentCollections(undefined)).toEqual({})
    expect(contentCollections({ types: 'nope' })).toEqual({})
    expect(contentCollections({ types: { news: { kind: 'multi' } } })).toEqual({})
  })
})

describe('statusFilterProblems', () => {
  it('passes when the preset was built from the same collection UI', () => {
    expect(statusFilterProblems(news, workflowUi, shapes(news, workflowUi))).toEqual([])
  })

  it('passes when neither the model nor the UI resolves a workflow', () => {
    expect(statusFilterProblems(news, {}, shapes(news))).toEqual([])
  })

  it('reports the unfiltered pipelines when the collection UI never reached the preset', () => {
    const problems = statusFilterProblems(news, workflowUi, shapes(news))
    expect(problems).toEqual([
      {
        collection: 'news',
        pipeline: 'listNews',
        expected: 'content.list:news?status=live',
        actual: 'content.list:news',
      },
      {
        collection: 'news',
        pipeline: 'readNews',
        expected: 'content.get:news?status=live',
        actual: 'content.get:news',
      },
    ])
  })

  it('reports a filter left over from a workflow that was renamed', () => {
    const pages: Record<string, CollectionModel> = {
      pages: {
        kind: 'multi',
        fields: { title: { type: 'text' }, status: { type: 'enum', options: ['draft', 'finished', 'published'] } },
      },
    }
    const renamed = { pages: { workflow: { field: 'status', live: 'finished', draft: 'draft' } } }
    expect(statusFilterProblems(pages, renamed, shapes(pages))).toEqual([
      {
        collection: 'pages',
        pipeline: 'listPages',
        expected: 'content.list:pages?status=finished',
        actual: 'content.list:pages?status=published',
      },
      {
        collection: 'pages',
        pipeline: 'readPage',
        expected: 'content.get:pages?status=finished',
        actual: 'content.get:pages?status=published',
      },
      {
        collection: 'pages',
        pipeline: 'resolvePage',
        expected: 'site.resolve:pages?home=home&status=finished',
        actual: 'site.resolve:pages?home=home&status=published',
      },
      {
        collection: 'pages',
        pipeline: 'resolvePage',
        expected: 'site.resolveLinks:pages?home=home&status=finished',
        actual: 'site.resolveLinks:pages?home=home&status=published',
      },
    ])
  })

  it('passes the resolve pipelines of pages and of a mounted collection that the preset built', () => {
    const routed: Record<string, CollectionModel> = {
      settings: { kind: 'single', fields: { title: { type: 'text' } } },
      pages: {
        kind: 'multi',
        fields: {
          slug: { type: 'slug' },
          title: { type: 'text' },
          status: { type: 'enum', options: ['draft', 'published'] },
        },
      },
      blog: {
        kind: 'multi',
        mount: true,
        fields: {
          slug: { type: 'slug' },
          title: { type: 'text' },
          status: { type: 'enum', options: ['draft', 'published'] },
        },
      },
    }
    const built = shapes(routed)
    expect(built.some((pipeline) => pipeline.name === 'resolveBlog')).toBe(true)
    expect(statusFilterProblems(routed, {}, built)).toEqual([])
  })

  it('reports a public resolve pipeline that an override left without the workflow filter', () => {
    const pages: Record<string, CollectionModel> = {
      pages: {
        kind: 'multi',
        fields: {
          slug: { type: 'slug' },
          title: { type: 'text' },
          status: { type: 'enum', options: ['draft', 'published'] },
        },
      },
    }
    const overridden = shapes(pages).map((pipeline) =>
      pipeline.name === 'resolvePage'
        ? {
            name: pipeline.name,
            steps: ['authn.identifyUser', 'authz.require:pages.read', 'site.resolve:pages?home=home'],
          }
        : pipeline,
    )
    expect(statusFilterProblems(pages, {}, overridden)).toEqual([
      {
        collection: 'pages',
        pipeline: 'resolvePage',
        expected: 'site.resolve:pages?home=home&status=published',
        actual: 'site.resolve:pages?home=home',
      },
    ])
  })

  it('reports a public resolve whose status given twice ends on a draft, and passes the reverse order', () => {
    const pages: Record<string, CollectionModel> = {
      pages: {
        kind: 'multi',
        fields: {
          slug: { type: 'slug' },
          title: { type: 'text' },
          status: { type: 'enum', options: ['draft', 'published'] },
        },
      },
    }
    const resolveWith = (step: string) =>
      shapes(pages).map((pipeline) =>
        pipeline.name === 'resolvePage'
          ? { name: pipeline.name, steps: ['authn.identifyUser', 'authz.require:pages.read', step] }
          : pipeline,
      )
    expect(
      statusFilterProblems(pages, {}, resolveWith('site.resolve:pages?home=home&status=published&status=draft')).map(
        (problem) => problem.actual,
      ),
    ).toEqual(['site.resolve:pages?home=home&status=published&status=draft'])
    expect(
      statusFilterProblems(pages, {}, resolveWith('site.resolve:pages?home=home&status=draft&status=published')),
    ).toEqual([])
  })

  it('leaves a resolve behind authn.requireUser unfiltered, as a signed-in preview, but not one behind authn.identifyUser', () => {
    const pages: Record<string, CollectionModel> = {
      pages: {
        kind: 'multi',
        fields: {
          slug: { type: 'slug' },
          title: { type: 'text' },
          status: { type: 'enum', options: ['draft', 'published'] },
        },
      },
    }
    const extra: PipelineShape[] = [
      {
        name: 'previewPageDraft',
        steps: ['authn.requireUser', 'authz.require:pages.write', 'site.resolve:pages?home=home'],
      },
      { name: 'resolvePageAgain', steps: ['authn.identifyUser', 'site.resolve:pages?home=home'] },
    ]
    expect(statusFilterProblems(pages, {}, [...shapes(pages), ...extra]).map((problem) => problem.pipeline)).toEqual([
      'resolvePageAgain',
    ])
  })

  describe('the sortable and filter arguments of the list step', () => {
    const withListStep = (
      collections: Record<string, CollectionModel>,
      ui: typeof workflowUi | undefined,
      step: string,
    ): PipelineShape[] =>
      shapes(collections, ui).map((pipeline) =>
        pipeline.name === 'listNews' ? { name: pipeline.name, steps: ['authn.identifyUser', step] } : pipeline,
      )

    it('passes a list step that carries sortable beside the status filter, in either order', () => {
      for (const step of [
        'content.list:news?status=live&sortable=title',
        'content.list:news?sortable=title,id&status=live',
      ]) {
        expect(statusFilterProblems(news, workflowUi, withListStep(news, workflowUi, step)), step).toEqual([])
      }
    })

    it('passes a list step with sortable alone for a collection without a workflow', () => {
      const plain: Record<string, CollectionModel> = { news: { kind: 'multi', fields: { title: { type: 'text' } } } }
      expect(
        statusFilterProblems(plain, {}, withListStep(plain, undefined, 'content.list:news?sortable=title')),
      ).toEqual([])
    })

    it('still reports a missing, a wrong and a leftover status filter next to sortable', () => {
      const problems = (
        collections: Record<string, CollectionModel>,
        ui: typeof workflowUi | undefined,
        step: string,
      ) =>
        statusFilterProblems(collections, ui ?? {}, withListStep(collections, ui, step)).filter(
          (problem) => problem.pipeline === 'listNews',
        )
      expect(problems(news, workflowUi, 'content.list:news?sortable=title')).toEqual([
        {
          collection: 'news',
          pipeline: 'listNews',
          expected: 'content.list:news?status=live',
          actual: 'content.list:news?sortable=title',
        },
      ])
      expect(problems(news, workflowUi, 'content.list:news?status=entwurf&sortable=title')).toHaveLength(1)
      const plain: Record<string, CollectionModel> = { news: { kind: 'multi', fields: { title: { type: 'text' } } } }
      expect(problems(plain, undefined, 'content.list:news?status=live&sortable=title')).toHaveLength(1)
    })

    it('passes a list step that carries filter beside the status filter and sortable', () => {
      for (const step of [
        'content.list:news?status=live&filter=title',
        'content.list:news?filter=title,id&sortable=title&status=live',
      ]) {
        expect(statusFilterProblems(news, workflowUi, withListStep(news, workflowUi, step)), step).toEqual([])
      }
    })

    it('still reports a missing status filter next to filter', () => {
      const problems = statusFilterProblems(
        news,
        workflowUi,
        withListStep(news, workflowUi, 'content.list:news?filter=title'),
      ).filter((problem) => problem.pipeline === 'listNews')
      expect(problems).toEqual([
        {
          collection: 'news',
          pipeline: 'listNews',
          expected: 'content.list:news?status=live',
          actual: 'content.list:news?filter=title',
        },
      ])
    })

    it('keeps comparing filter when the collection has a field of that name', () => {
      const rows: Record<string, CollectionModel> = {
        news: {
          kind: 'multi',
          fields: { filter: { type: 'text' }, status: { type: 'enum', options: ['entwurf', 'live'] } },
        },
      }
      const problems = statusFilterProblems(
        rows,
        workflowUi,
        withListStep(rows, workflowUi, 'content.list:news?status=live&filter=x'),
      ).filter((problem) => problem.pipeline === 'listNews')
      expect(problems).toHaveLength(1)
    })

    it('keeps comparing sortable when the collection has a field of that name, where it is a filter', () => {
      const rows: Record<string, CollectionModel> = {
        news: {
          kind: 'multi',
          fields: { sortable: { type: 'text' }, status: { type: 'enum', options: ['entwurf', 'live'] } },
        },
      }
      const problems = statusFilterProblems(
        rows,
        workflowUi,
        withListStep(rows, workflowUi, 'content.list:news?status=live&sortable=x'),
      ).filter((problem) => problem.pipeline === 'listNews')
      expect(problems).toHaveLength(1)
    })
  })

  it('ignores a pipeline the consumer excluded', () => {
    const withoutList = shapes(news).filter((pipeline) => pipeline.name !== 'listNews')
    expect(statusFilterProblems(news, workflowUi, withoutList).map((problem) => problem.pipeline)).toEqual(['readNews'])
  })

  it('ignores a pipeline whose content step the consumer replaced', () => {
    const overridden = shapes(news).map((pipeline) =>
      pipeline.name === 'listNews'
        ? { name: pipeline.name, steps: ['authn.identifyUser', 'content.list:archive'] }
        : pipeline,
    )
    expect(statusFilterProblems(news, workflowUi, overridden).map((problem) => problem.pipeline)).toEqual(['readNews'])
  })

  it('passes a single collection with a workflow when the preset built its read pipeline', () => {
    const single: Record<string, CollectionModel> = {
      profile: { kind: 'single', fields: { status: { type: 'enum', options: ['draft', 'published'] } } },
    }
    expect(statusFilterProblems(single, {}, shapes(single))).toEqual([])
  })

  it("reports a single collection's public read pipeline that an override left without the status filter", () => {
    const single: Record<string, CollectionModel> = {
      profile: { kind: 'single', fields: { status: { type: 'enum', options: ['draft', 'published'] } } },
    }
    const overridden = shapes(single).map((pipeline) =>
      pipeline.name === 'getProfile'
        ? { name: pipeline.name, steps: ['authn.identifyUser', 'authz.require:profile.read', 'content.get:profile'] }
        : pipeline,
    )
    expect(statusFilterProblems(single, {}, overridden)).toEqual([
      {
        collection: 'profile',
        pipeline: 'getProfile',
        expected: 'content.get:profile?status=published',
        actual: 'content.get:profile',
      },
    ])
  })

  it('ignores a single collection without a workflow and the hardcoded ones', () => {
    const single: Record<string, CollectionModel> = {
      profile: { kind: 'single', fields: { bio: { type: 'text' } } },
      settings: { kind: 'single', fields: { status: { type: 'enum', options: ['draft', 'published'] } } },
    }
    expect(statusFilterProblems(single, {}, shapes(single))).toEqual([])
  })
})

describe('the reads of a pipeline of your own', () => {
  const latest: PipelineShape = {
    name: 'latestNews',
    steps: ['authn.identifyUser', 'content.list:news', 'authz.fields:news?shape=list'],
  }
  const own = (steps: readonly string[], name = 'latestNews'): PipelineShape => ({ name, steps })
  const check = (
    extra: PipelineShape[],
    http: readonly string[] | undefined,
    ui: PresetUi = workflowUi,
    collections = news,
  ) => statusFilterProblems(collections, ui, [...shapes(collections, ui), ...extra], http)

  it('reports a list step without the workflow filter in a pipeline an HTTP trigger reaches', () => {
    expect(check([latest], ['latestNews'])).toEqual([
      {
        collection: 'news',
        pipeline: 'latestNews',
        expected: 'content.list:news?status=live',
        actual: 'content.list:news',
        own: true,
      },
    ])
  })

  it('reports a get step the same way', () => {
    expect(check([own(['authn.identifyUser', 'content.get:news?slug=x'])], ['latestNews'])).toEqual([
      {
        collection: 'news',
        pipeline: 'latestNews',
        expected: 'content.get:news?slug=x&status=live',
        actual: 'content.get:news?slug=x',
        own: true,
      },
    ])
  })

  it('does not look at pipelines of your own without the HTTP route list', () => {
    expect(check([latest], undefined)).toEqual([])
  })

  it('leaves a pipeline no HTTP trigger reaches alone', () => {
    expect(check([latest], ['somethingElse'])).toEqual([])
  })

  it('passes a step that carries the workflow filter, with other arguments in any order', () => {
    for (const step of [
      'content.list:news?status=live',
      'content.list:news?sortable=title&status=live',
      'content.list:news?status=live&locale=de',
    ]) {
      expect(check([own(['authn.identifyUser', step])], ['latestNews']), step).toEqual([])
    }
  })

  it('reports a step that filters on another status than the live one', () => {
    expect(
      check([own(['authn.identifyUser', 'content.list:news?status=entwurf'])], ['latestNews']).map(
        (problem) => problem.actual,
      ),
    ).toEqual(['content.list:news?status=entwurf'])
  })

  it('reads a status given twice as the step does, by its last entry', () => {
    expect(
      check([own(['authn.identifyUser', 'content.list:news?status=live&status=entwurf'])], ['latestNews']),
    ).toEqual([
      {
        collection: 'news',
        pipeline: 'latestNews',
        expected: 'content.list:news?status=live',
        actual: 'content.list:news?status=live&status=entwurf',
        own: true,
      },
    ])
    expect(check([own(['authn.identifyUser', 'content.get:news?status=entwurf&status=live'])], ['latestNews'])).toEqual(
      [],
    )
  })

  it('passes a step behind authn.requireUser and reports one before it', () => {
    expect(check([own(['authn.requireUser', 'content.list:news'])], ['latestNews'])).toEqual([])
    expect(
      check([own(['content.list:news', 'authn.requireUser', 'content.get:news'])], ['latestNews']).map(
        (problem) => problem.actual,
      ),
    ).toEqual(['content.list:news'])
  })

  it('does not count authz.require as a sign-in', () => {
    expect(
      check([own(['authn.identifyUser', 'authz.require:news.manage', 'content.list:news'])], ['latestNews']),
    ).toHaveLength(1)
  })

  it('leaves a pipeline alone that the collection names in unfilteredPipelines', () => {
    const ui = { news: { ...workflowUi.news, unfilteredPipelines: ['latestNews'] } }
    expect(check([latest], ['latestNews'], ui)).toEqual([])
    expect(
      check([own(['authn.identifyUser', 'content.list:news'], 'other')], ['other'], ui).map(
        (problem) => problem.pipeline,
      ),
    ).toEqual(['other'])
  })

  it('honours unfilteredPipelines of a collection whose workflow the status field derives', () => {
    const derived: Record<string, CollectionModel> = {
      news: {
        kind: 'multi',
        fields: { title: { type: 'text' }, status: { type: 'enum', options: ['draft', 'published'] } },
      },
    }
    expect(check([latest], ['latestNews'], {}, derived).map((problem) => problem.expected)).toEqual([
      'content.list:news?status=published',
    ])
    expect(check([latest], ['latestNews'], { news: { unfilteredPipelines: ['latestNews'] } }, derived)).toEqual([])
  })

  it('never lets unfilteredPipelines silence the preset check', () => {
    const ui = { news: { ...workflowUi.news, unfilteredPipelines: ['listNews', 'readNews'] } }
    const problems = statusFilterProblems(news, ui, shapes(news), ['listNews', 'readNews'])
    expect(problems.map((problem) => problem.pipeline)).toEqual(['listNews', 'readNews'])
    expect(problems.every((problem) => problem.own === undefined)).toBe(true)
  })

  it('passes the pipelines the preset built, which an HTTP trigger reaches', () => {
    const built = shapes(news, workflowUi)
    expect(
      statusFilterProblems(
        news,
        workflowUi,
        built,
        built.map((pipeline) => pipeline.name),
      ),
    ).toEqual([])
  })

  it('passes a preset pipeline with the filter the preset writes under the workflow field', () => {
    const state: Record<string, CollectionModel> = {
      news: {
        kind: 'multi',
        fields: { title: { type: 'text' }, state: { type: 'enum', options: ['entwurf', 'live'] } },
      },
    }
    const ui = { news: { workflow: { field: 'state', live: 'live', draft: 'entwurf' } } }
    const built = shapes(state, ui)
    expect(
      statusFilterProblems(
        state,
        ui,
        built,
        built.map((pipeline) => pipeline.name),
      ),
    ).toEqual([])
    expect(
      statusFilterProblems(
        state,
        ui,
        [...built, own(['authn.identifyUser', 'content.list:news?state=live'])],
        ['latestNews'],
      ),
    ).toEqual([])
    expect(
      statusFilterProblems(state, ui, [...built, own(['authn.identifyUser', 'content.list:news'])], ['latestNews']).map(
        (problem) => problem.expected,
      ),
    ).toEqual(['content.list:news?state=live'])
  })

  it('leaves the step the preset check already reports to that check', () => {
    const overridden = shapes(news).map((pipeline) =>
      pipeline.name === 'listNews'
        ? { name: pipeline.name, steps: ['authn.identifyUser', 'content.list:news'] }
        : pipeline,
    )
    const problems = statusFilterProblems(news, workflowUi, overridden, ['listNews', 'readNews'])
    expect(problems.map((problem) => `${problem.pipeline}:${problem.own === true}`)).toEqual([
      'listNews:false',
      'readNews:false',
    ])
  })

  it('checks a preset-named pipeline whose step now reads another collection', () => {
    const both: Record<string, CollectionModel> = {
      ...news,
      archive: {
        kind: 'multi',
        fields: { title: { type: 'text' }, status: { type: 'enum', options: ['draft', 'published'] } },
      },
    }
    const overridden = shapes(both, workflowUi).map((pipeline) =>
      pipeline.name === 'listNews'
        ? { name: pipeline.name, steps: ['authn.identifyUser', 'content.list:archive'] }
        : pipeline,
    )
    const problems = statusFilterProblems(both, workflowUi, overridden, ['listNews'])
    expect(problems).toEqual([
      {
        collection: 'archive',
        pipeline: 'listNews',
        expected: 'content.list:archive?status=published',
        actual: 'content.list:archive',
        own: true,
      },
    ])
  })

  it('ignores a collection without a workflow, an unknown one and a hardcoded one', () => {
    const plain: Record<string, CollectionModel> = {
      news: { kind: 'multi', fields: { title: { type: 'text' } } },
      settings: { kind: 'single', fields: { status: { type: 'enum', options: ['draft', 'published'] } } },
    }
    const steps = ['authn.identifyUser', 'content.list:news', 'content.list:ghost', 'content.get:settings']
    expect(statusFilterProblems(plain, {}, [own(steps)], ['latestNews'])).toEqual([])
  })
})

describe('statusFilterFailure for a pipeline of your own', () => {
  it('names the pipeline, the expected step and the three ways out', () => {
    const problems = statusFilterProblems(
      news,
      workflowUi,
      [{ name: 'latestNews', steps: ['authn.identifyUser', 'content.list:news'] }],
      ['latestNews'],
    )
    const message = statusFilterFailure(problems) ?? ''
    expect(message).toContain('a caller without a session would receive drafts')
    expect(message).toContain('pipeline "latestNews" runs "content.list:news"')
    expect(message).toContain('content.list:news?status=live')
    expect(message).toContain('authn.requireUser')
    expect(message).toContain('unfilteredPipelines')
    expect(message).toContain('label.singular and label.plural')
    expect(message).not.toContain('kestrel-web 4')
  })

  it("puts the preset's pipelines and yours in one message, each with its own fix", () => {
    const problems = statusFilterProblems(
      news,
      workflowUi,
      [...shapes(news), { name: 'latestNews', steps: ['content.list:news'] }],
      ['latestNews'],
    )
    const message = statusFilterFailure(problems) ?? ''
    expect(message.indexOf('pipeline "listNews"')).toBeLessThan(message.indexOf('pipeline "latestNews"'))
    expect(message).toContain('definePreset({ modules, features, collections, collectionsUi })')
    expect(message).toContain('unfilteredPipelines')
  })
})

describe('projectStatusFilter', () => {
  const content = { name: 'content/default' }
  const configModules = [{ use: '@michaelthielemann/kestrel-content-default', config: { types: news } }]
  const latest = { name: 'latestNews', steps: ['authn.identifyUser', 'content.list:news'] }

  it("fails for a pipeline of your own an HTTP trigger reaches without the filter, next to the preset's", () => {
    const { failure, warning } = projectStatusFilter(
      { '@michaelthielemann/kestrel-content-default': content },
      configModules,
      'content/default',
      workflowUi,
      [...shapes(news), latest],
      ['latestNews'],
    )
    expect(failure).toContain('pipeline "listNews"')
    expect(failure).toContain('pipeline "latestNews"')
    expect(warning).toBeUndefined()
  })

  it('passes a pipeline of your own with the filter, behind authn.requireUser, without an HTTP trigger or named in unfilteredPipelines', () => {
    const built = shapes(news, workflowUi)
    const run = (pipelines: PipelineShape[], http: string[], ui: PresetUi = workflowUi) =>
      projectStatusFilter(
        { '@michaelthielemann/kestrel-content-default': content },
        configModules,
        'content/default',
        ui,
        pipelines,
        http,
      )
    expect(
      run(
        [...built, { name: 'latestNews', steps: ['authn.identifyUser', 'content.list:news?status=live'] }],
        ['latestNews'],
      ),
    ).toEqual({})
    expect(
      run([...built, { name: 'latestNews', steps: ['authn.requireUser', 'content.list:news'] }], ['latestNews']),
    ).toEqual({})
    expect(run([...built, latest], [])).toEqual({})
    expect(
      run([...built, latest], ['latestNews'], { news: { ...workflowUi.news, unfilteredPipelines: ['latestNews'] } }),
    ).toEqual({})
  })

  it('warns about the unfilteredPipelines names no HTTP trigger reaches', () => {
    const ui = { news: { ...workflowUi.news, unfilteredPipelines: ['ghost'] } }
    const { failure, warning } = projectStatusFilter(
      { '@michaelthielemann/kestrel-content-default': content },
      configModules,
      'content/default',
      ui,
      shapes(news, ui),
      ['listNews'],
    )
    expect(failure).toBeUndefined()
    expect(warning).toContain('news: unfilteredPipelines names "ghost", which no HTTP trigger reaches')
  })

  it("leaves the reads of a collection to content-default when its liveWhen states the workflow's live status", () => {
    const covered = [
      {
        use: '@michaelthielemann/kestrel-content-default',
        config: { types: news, liveWhen: { news: { status: 'live' } } },
      },
    ]
    const pipelines = [
      ...shapes(news, workflowUi),
      { name: 'latestNews', steps: ['authn.identifyUser', 'content.list:news'] },
    ]
    expect(
      projectStatusFilter(
        { '@michaelthielemann/kestrel-content-default': content },
        covered,
        'content/default',
        workflowUi,
        pipelines,
        ['latestNews'],
      ),
    ).toEqual({})
  })

  it('still reports the reads of a collection whose liveWhen names another status', () => {
    const other = [
      {
        use: '@michaelthielemann/kestrel-content-default',
        config: { types: news, liveWhen: { news: { status: 'entwurf' } } },
      },
    ]
    const pipelines = [
      ...shapes(news, workflowUi),
      { name: 'latestNews', steps: ['authn.identifyUser', 'content.list:news'] },
    ]
    expect(
      projectStatusFilter(
        { '@michaelthielemann/kestrel-content-default': content },
        other,
        'content/default',
        workflowUi,
        pipelines,
        ['latestNews'],
      ).failure,
    ).toContain('pipeline "latestNews"')
  })

  it('leaves the unfilteredPipelines names of a covered collection to content-default', () => {
    const ui = { news: { ...workflowUi.news, unfilteredPipelines: ['ghost'] } }
    const covered = [
      {
        use: '@michaelthielemann/kestrel-content-default',
        config: { types: news, liveWhen: { news: { status: 'live' } } },
      },
    ]
    expect(
      projectStatusFilter(
        { '@michaelthielemann/kestrel-content-default': content },
        covered,
        'content/default',
        ui,
        shapes(news, ui),
        ['listNews'],
      ),
    ).toEqual({})
  })

  it('reports nothing for a project that filters everywhere', () => {
    expect(
      projectStatusFilter(
        { '@michaelthielemann/kestrel-content-default': content },
        configModules,
        'content/default',
        workflowUi,
        shapes(news, workflowUi),
        ['listNews'],
      ),
    ).toEqual({})
  })
})

describe('unknownUnfilteredPipelines', () => {
  it('names each entry that no HTTP trigger reaches and stays silent for the others', () => {
    const ui = { news: { unfilteredPipelines: ['latestNews', 'ghost'] }, pages: { unfilteredPipelines: [] }, blog: {} }
    const message = unknownUnfilteredPipelines(ui, ['latestNews']) ?? ''
    expect(message).toContain('news: unfilteredPipelines names "ghost"')
    expect(message).not.toContain('latestNews')
    expect(unknownUnfilteredPipelines(ui, ['latestNews', 'ghost'])).toBeUndefined()
  })
})

describe('statusFilterFailure', () => {
  it('stays silent without problems', () => {
    expect(statusFilterFailure([])).toBeUndefined()
  })

  it('names the collection, the expected filter and the fix', () => {
    const message = statusFilterFailure(statusFilterProblems(news, workflowUi, shapes(news))) ?? ''
    expect(message).toContain('news')
    expect(message).toContain('content.list:news?status=live')
    expect(message).toContain('definePreset({ modules, features, collections, collectionsUi })')
  })
})
