# Insights

`/admin/insights` shows the booted Kestrel instance: every module with its contracts, config
variables, steps and pipelines, every trigger, process-local live numbers, and a wiring graph. The
data comes from the `insights` module (`@michaelthielemann/kestrel-insights`) through three routes the
preset wires when the `insights` feature is on:

| route | pipeline | permission |
|---|---|---|
| `GET /api/admin/insights/manifest` | `insightsManifest` (`authn.requireUser`, `authz.require:insights.read`, `insights.readManifest`) | `insights.read` |
| `GET /api/admin/insights/stats` | `insightsStats` (same guard, `insights.readStats`) | `insights.read` |
| `GET /api/admin/insights/load` | `insightsLoad` (same guard, `insights.readLoad`) | `insights.read` |

The manifest is static for the lifetime of the process (modules, versions, config *schemas* without
values, step descriptions, pipelines with step order, triggers). The stats are counters and
percentiles aggregated in this process only; they reset on restart and differ per instance behind a
load balancer. The page says so above the live tab. With `references` or `links`, the live tab shows how many places of the
content lead to nothing, with a link to System, "Broken references". This number is read from the content, not from the process, when the tab opens and with
"Refresh"; it names no person and keeps no history. The load holds samples of about a minute of the same
process, the last 60 minutes and the whole time since the start; it is a larger answer, so the page reads it
once a minute, not in a hidden tab, and the stats every five seconds.

## Config
The first tab lists every config variable of every module, grouped by module, with its path, type,
required flag, effective value, default and set/default/missing status. The module heading links to
the module page, and the table is named after it (`aria-labelledby`), so the grouping is announced.
A bare `/admin/insights` lands on the first tab of the strip: `DEFAULT_TAB` is `TAB_IDS[0]`, so the
strip order is the single source of truth and reordering `TAB_IDS` moves the landing tab with it. A
`?tab=` deep link still wins over the default, and an unknown value falls back to the first tab.

The effective value (`value` on a config variable) is what the config sets, otherwise the schema
default. The backend serialises it as a JSON snapshot:
functions, class instances and Buffers become type labels such as `"[function]"`, a `Date` its ISO
string, and long strings, wide arrays, deep nesting and cycles are truncated with a marker. The
admin renders that snapshot with `JSON.stringify`, carries the full text in `title`, and offers a copy
button from 24 characters on; in the Value and Default columns of the config table, a long snapshot
wraps onto further lines within a bounded width instead of forcing the column wider.

A variable that is redacted — `redacted: true` from the backend, or `secret` in the schema — shows a
lock icon and the word "redacted" and never a value, neither in the Value nor in the Default column,
and its value is also excluded from the filter. The filter box matches module name, variable path and
visible value.

`value` and `redacted` are both optional in `InsightsConfigVariable`, so a backend that answers
without them renders an em dash in the Value column instead of failing. Modules with no config
variable at all are collected behind a collapsed disclosure below the tables. The module detail page
renders the same table component (`InsightsConfigVariables.vue`), Value column included.

### Origin of a default value

A module entry can carry its config as `{ config?, defaults?: { from, values } }` instead of a
single `config` object: `presetModuleConfig()` (`layers/core/pipelines/config.ts`) builds every
module's config this way, putting everything it derives into `defaults.values` under
`from: "preset"` and leaving `config` to the consumer's own values and `overrides`. A value passed to
one of the builder's options and handed to the module as given, such as `audit.retentionDays`,
`mfa.enforce`, `session.minPasswordLength` or `ratelimit.login`, is the consumer's own and lands in
`config`; a value the builder fills in because the option is absent stays in `defaults`. A variable whose
path only `defaults.values` carries answers `status: "default"` with `source` set to that name; the
Status column then reads "Default · Preset" instead of a bare "Default", in the same blue as any
other default. A path `config` carries — the consumer's own, or an override of a preset value — is
`status: "set"` and never carries `source`, the same green dot as before. Secrets redact the same way
in both layers.

## Recent failures
`stats().recentFailures` merges two ring buffers of the last failed runs of this process, newest first, each
`{ at, runId, pipeline, trigger: { kind, name }, status, ms, code?, step?, message? }`. One ring holds server-side
failures (status 500 and above, and every run that is not HTTP-triggered), the other the remaining failed
runs, so a flood of 401s does not push out a 500. The size of each ring is the `recentFailures` config of the
`insights` module (default 50, `0` turns both off); the list holds up to twice that. `InsightsFailures.vue`
renders it above the pipeline counters on the live tab: time (`KestrelUiRelativeTime`: the relative time,
with the absolute time on hover and focus), pipeline, trigger, status, code, step, message
and run id. The message wraps, every other long value wraps inside an `.insights-chip`, and
`KestrelUiEmptyState` covers the case of no failure yet.

`message` is the text the caller already received in the HTTP answer, truncated by the backend and never
a stack — an unexpected `throw` only contributes `"<pipeline>/<step>: unexpected <ErrorName>"`, its own
text and stack stay in the process log. Module authors must therefore keep connection strings, tokens
and other secrets out of `error.message`; whatever a step puts there reaches both the caller and this
table.

The field is optional in `InsightsStats`, so an admin built against an older backend that answers
without `recentFailures` renders the empty state instead of failing.

## Server load
The live tab says first what was wrong in the last 60 minutes, why it matters and what to do. Every line reads the
samples of `recent` only, so it goes away by itself; what lies further back stays at the figures and in the tables,
with its number since the start. A sample later than the time of the server, whose clock was set back, does not count.
Where the cause is not known from the numbers, the text names the entry that ran or held longest since the start as a
possible one and links to its row, from where a link leads back. A step shorter than the pause or the hold it would have
to explain is not named, and for a group that was cut off only a step that stands in that group and nowhere else in the
pipeline. The all-clear needs counters and a sample of the last three minutes, and it is taken back as soon as the
counters or the load cannot be read. When the load is read but has no sample of the last three minutes, a line says so
and points to the log of the server; another one says when only the counters are not answered. A screen reader hears the
lines again only when another one comes or one goes. The warning levels are in `LOAD_BOUNDS` of `utils/insights-load.ts`:

| reported | when |
|---|---|
| memory | the last sample, or the highest of the last 60 minutes, reaches 85 % of the memory limit; never without a limit |
| changes not saved | one atomic group did not begin or was aborted at the time limit (`abortedGroups`) |
| failed calls | one call to the database gave up waiting (`timedOutCalls`) |
| event loop | busy for at least 90 % of the time in at least 3 of the last 60 samples |
| standstill | a pause of at least one second in at least 3 of the last 60 samples |
| database | atomic groups held it for more than half of the time in at least 3 of the last 60 samples |

The panel shows the last sample as figures, each with an explanation behind its button, and the samples as
curves or as a table. A minute without a measurement is a gap: the line breaks, the stretch is hatched, and
the table has a row that says so. Between two samples that were merged only the length of a gap is known, so
since the start the whole stretch between them is hatched. A merged sample holds the peak of the memory and of the
pauses and the average of every share, and the texts say so. When the last sample is older than three minutes, by
the time of the server, which goes on while it does not answer, the figures show a dash and when the last
measurement was. After a restart the page reads the load again at once and drops that of the process before.
Before the first sample, one minute after the start, the panel says that there are none yet.

The table of the atomic groups marks a group that held the database for more than one second or was cut off, both since
the start. The share of the waits over 10 ms is only known since the start and stands at the figure.

The database figures count the calls of all modules that report their use. The replication reads through a
connection of its own and is not counted. The memory is that of the server process: with
`isolation.process` of `images-default` the processes that render images come on top.

## Boot warnings
`manifest.warnings` is the static list of non-fatal conditions the instance's boot found — the same
entries as the core's `kestrel.warnings` — visible above the tabs on every one, for anyone with
`insights.read`. Each entry is `{ code, message, ...context }`, where every context field besides `code`
and `message` is a string (a pipeline name, an event, a step, a key). `InsightsBootWarnings.vue` renders
nothing for an empty list. The messages are English, so an account that may not manage the system reads only how
many warnings there are and that an administrator can check them; for the others a code chip, the message, and a definition list of the context
fields, in the fixed order `pipeline`, `event`, `step`, `key` with a translated label, followed by any
other field alphabetically under its raw key. This is deliberate: a boot check a later minor adds needs no
admin change to show up correctly, known field or not.

## Recent failures vs. boot warnings
A boot warning is static and about configuration; a recent failure is a run that actually happened. Each
attempt at a delivery is a run like any other, so it counts in `stats()` of the process that ran it —
`recentFailures` and `pipelines[].failed` both see it. What never reaches `stats()` or `manifest.warnings`
is the *delivery* itself, the fact that a queue row or an inline listener gave up for good after its last
attempt: that count lives only in `events.readDeliveryStatus`, which folds every attempt of one delivery
into a single dead/not-dead outcome. See the dashboard link and the System → Events tab.

## Enabling it
- Install `@michaelthielemann/kestrel-insights` — it is an optional peer dependency of kestrel-web, so
  it is not there by default. `@vue-flow/core` and `@dagrejs/dagre` are needed for the graph tab only.
- `shared/model.ts`: add `"insights"` to `features`. `presetModuleConfig()` then adds
  `{ use: "@michaelthielemann/kestrel-insights", config: {} }` to the module list itself; a
  hand-written `modules` list (your own responsibility, consumer guide §3) has to carry that entry.
- The role that should see the page needs `insights.read` (the example admin role has `*`).

Without the module the page renders an info alert ("not available"); without the permission a
warning. The rail link, the page and the requests for the manifest, the stats and the load all follow the
`insightsManifest`, `insightsStats` and `insightsLoad` capabilities from the booted schema
(`useCapabilities().has('insightsManifest')`), not a role name — any role whose `authz.require`
permission the insights module's pipelines are gated on sees them.

## Pieces
- `layers/admin/app/composables/useInsights.ts` — one `useState` holding manifest, stats, server load and
  the availability (`ok`, `notFound`, `forbidden`, `error`); `loadManifest()` is cached, `loadStats()` and
  `loadServerLoad()` are what `useInsightsLive()` polls for the live tab.
- `InsightsLoadFindings` (what is over its warning level), `InsightsLoad` (figures, curves, table) and
  `InsightsGroups` (atomic groups) — the parts of the live tab about the load; `utils/insights-load.ts`
  holds the warning levels and finds the gaps, `useLoadCurves()` puts the samples into words, and `useLiveRows()`
  leads from a finding to its row.
- `InsightsContent` — the number of broken references, from `useBrokenCount()`, which the overview uses as well.
- `pages/admin/insights/index.vue` — the tab shell (`?tab=config|modules|pipelines|triggers|live|graph`).
- `utils/insights-tabs.ts` — `INSIGHTS_TABS` (strip order), `DEFAULT_INSIGHTS_TAB` (its first entry)
  and `insightsTabFromQuery`, so strip order and landing tab cannot drift apart.
- `pages/admin/insights/modules/[...name].vue` — one module: contracts, config variables with
  set/not-set status (secrets never show a default), owned steps with their descriptions, pipelines
  that use the module.
- `components/Insights*.vue` — one component per tab plus `InsightsConfigVariables` (the per-module
  config table, shared by the config tab and the module page), `InsightsConfigValue` (one value cell:
  redaction, truncation, copy button), `InsightsStepCard`, `InsightsSchema` (a depth-limited JSON
  Schema renderer).
- `assets/scss/_insights.scss`: `.insights-chip` never wraps inside itself and ellipsizes past
  `16rem` (full value in `title`); a table cell holding several chips (steps, triggers,
  provides/requires/optional) gets `.insights-chip-cell` so wrapping happens between chips, not
  inside one.
- `utils/insights-format.ts` — pure helpers over the manifest (config summary, pipelines using a
  module, triggers of a pipeline, formatting); tested against
  `utils/__fixtures__/insights-manifest.json` and `insights-stats.json`, which mirror the API shapes
  in `layers/core/app/types/api.ts`.

## Graph
`InsightsGraph.vue` renders the toolbar, legend, side panel and text alternative; it lazily imports
the canvas through `defineAsyncComponent(() => import('#kestrel-insights-canvas'))` inside
`<ClientOnly>`. The `insights-graph` Nuxt module of the admin layer points that alias at
`InsightsGraphCanvas.vue` when `@vue-flow/core` and `@dagrejs/dagre` are installed (both are optional
peer dependencies) and adds them to Vite's `optimizeDeps`; otherwise it points at
`InsightsGraphUnavailable.vue`, which renders a notice, so consumers without the graph packages build
without them. Only the canvas component imports Vue Flow, so the rest of the admin bundle never
carries it. `utils/insights-graph.ts` builds the graph without any DOM:

Each module becomes one node showing its config count and how many distinct HTTP error codes its
steps declare (`insights.graph.errors` — codes declared in `describe().errors`, not runtime error
occurrences; both counts render in the same muted colour as the step count). Edges show contract
relationships (solid where a module `requires` the contract, dashed where it only `optional`ly uses
it), pipeline order between the modules of consecutive steps (deduplicated per module pair, with the
pipeline names collected on the edge), and one node per trigger kind (HTTP, event, cron) pointing at
the module that starts its pipeline — the trigger label is translated from
`insights.graph.triggerHttp`/`triggerEvent`/`triggerCron`.

Modules are arranged in columns by dependency depth. `moduleLevels` gives a module the level of its
deepest provider plus one, following `requires` only (optional contracts do not count, cycles are cut); a
module without a provider sits in level 1, and trigger nodes form their own column in front. Each column
has a neutral heading ("Level N") with a sentence behind an info button. Event edges run from the module a sending
pipeline starts with (a pipeline with an `events.emit:<name>` step, drawn like the trigger edges) or that lists the
event in `emits` to the first step's module of each pipeline that event starts.

`utils/insights-layout.ts` holds `layoutGraph`, the only function that imports dagre. The column of a
card comes from its level, dagre orders the cards within the column (`ranker: 'none'`, so only the
vertical order is dagre's), and the result carries the column rectangles drawn behind the cards.
Cards are 148 by 40 px, edges are curved, the background is a dot grid that follows pan and zoom.

The toolbar holds the module search (dims non-matching cards and their edges, Enter selects and centres
the first hit), the connection toggles (wiring is on by default; events, pipelines and triggers are off),
the info button, the Graph/List switch, zoom, fit and fullscreen. The graph never draws smaller than its
text size: it starts at 100 % in the top left corner and a larger graph is scrolled. Full screen is a fixed
overlay inside the page with `role="dialog"`, a focus trap and Escape to leave; the focus returns to the
button. A selected card opens the 320 px panel (config state, uses, used by, sent and
events it receives with the pipeline each starts, contracts, counts, links to the module page and its
configuration); the other edges dim while a card is selected. Every card is focusable (Enter selects it). The list view is the
text alternative, grouped by level.

Below the phone breakpoint (`useIsPhone`, 640px) the canvas and panel give way to the list, with a
short hint above it; the toolbar keeps the search, the connection toggles and the info button, so the list can
show pipelines and triggers.
