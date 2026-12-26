# Testing

`pnpm test` runs vitest: unit tests, and component tests in a simulated DOM. `pnpm test:e2e` runs
the Playwright suite under `e2e/` in a real Chromium against a production build of the playground.
`pnpm test:e2e:visual` runs the screenshot comparisons of the same suite inside a pinned container.
Neither is part of `pnpm test`; CI runs them as the `e2e` and `visual` jobs.

## Running the end-to-end suite

```
pnpm exec playwright install chromium   # once per Playwright version
pnpm test:e2e
```

One run builds the playground (`pnpm build`), starts `playground/.output/server/index.mjs` on
`127.0.0.1:3091` with an empty data directory under the system temp directory, seeds it through the
API and runs every spec with one worker. The server is stopped and the data directory removed at the
end. A run takes about two minutes on a warm build cache, about 20 seconds of them for the build; `pnpm test:e2e:visual` about 30.

| variable | default | effect |
|---|---|---|
| `KESTREL_E2E_PORT` | `3091` | port of the server; 3000 and 3005 are refused |
| `KESTREL_E2E_WORK_DIR` | `<tmp>/kestrel-e2e-<port>` | data directory, seed ids and stored sessions of one run; wiped at start and end |
| `KESTREL_E2E_SKIP_BUILD` | unset | `1` reuses the existing `playground/.output` instead of building |
| `KESTREL_E2E_EVENTS_QUEUE` | unset | `1` starts the server with the `eventsQueue` feature, so events reach the delivery through the queue instead of being delivered directly |

Playwright's own flags pass through: `pnpm test:e2e -g "mounted"`, `pnpm test:e2e --project flows
--no-deps`, `pnpm test:e2e --headed`, `pnpm test:e2e --ui`.

## Lists with more entries than one page

The shared seed stays small, and `pnpm test:e2e` does not run the `populated` project, so its runtime does not grow.
`pnpm test:e2e:populated` runs it on its own (about 15 seconds, plus the build when there is none): a server of its own
on `KESTREL_E2E_PORT + 4` with its own data directory, filled through `e2e/support/populated-seed.ts` with 61 pages and
41 media files, more than the 25 rows a list shows. `e2e/specs/populated/` checks paging, the page size and the search
across pages of the page list and the media library in the browser; the CI `e2e` job calls it after `pnpm test:e2e:queue`.

Specs that need a server of their own start it with `startExtraServer()` from `e2e/support/extra-server.ts`, on a port
from `EXTRA_PORTS` in `e2e/support/env.ts` (`KESTREL_E2E_PORT` plus 1 to 4), and stop it with `await server.stop()`.

## The input fields

`e2e/inputs/kinds.ts` names every kind of field the admin edits. The block `inputs` (`e2e/fixtures/layer/app/blocks/Inputs.vue`),
the rows of its list and the collection `inputs` (`playground/shared/inputs.ts`, served with `KESTREL_PLAYGROUND_INPUTS=1`)
declare each of them, and `layers/admin/app/utils/input-kinds.dom.test.ts` fails when a field factory, a field type, an
editing component or a value of an option such as `display` has no entry, or when one of the three places declares a
field otherwise. It also fails when a component outside the field components has another number of text controls than
`e2e/inputs/form-files.ts` names for it.

`pnpm test:e2e:inputs` enters texts into all of them as an editor does, by keys, by paste and with the controls of the
field, and compares them with what the request to the server holds. The texts and the comparison come from
`@michaelthielemann/kestrel-contracts/testing/inputFields`. The run has two parts, which CI runs side by side in the job
`inputs`:

```bash
pnpm test:e2e:inputs specs/inputs/fields   # the fields in blocks, rows and collection entries
pnpm test:e2e:inputs specs/inputs/forms    # the forms with a text of their own, such as an account name
```

A text that is changed counts as `changed`, and as `corrected` when the field says so in its note. What the browser
already changed before the code of the admin gets it, such as the line breaks of a text pasted into a field with one
line, is named as `changed on the way in by the browser`.

The `fields` part also opens stored values and saves another field, which must leave them as they are, and types a text
and deletes it again. Its last field is one that drops spaces without a word, and the run fails when it is not found.

A run takes several minutes, so locally it is worth it when a field or a form of the admin changed. Each part writes
`e2e/test-results/inputs-<part>.txt`, which has the same bytes for the same outcomes. Where a text does not reach the
request as entered, `e2e/inputs/known-differences.ts` lists the fields, the texts, the outcome and the cause. The run
fails when a difference is missing there, when a listed one has another outcome, and when a listed one is gone; the
finding names the field and the text. The list says what happens today, not that it is right.

A new kind of field needs an entry in `INPUT_FIELDS`, the same declaration in the three places, its way of entering in
`e2e/inputs/entries.ts` or `e2e/inputs/choices.ts`, and stored values in `e2e/inputs/stored.ts`.

### The ways into the content

`layers/core/server/input-ways.test.ts`, part of `pnpm test`, sends the same values to the same fields through every
pipeline that puts the values of an entry somewhere: creating, updating, translating, the working copy, the import, the
versions, the trash, the workflow, planned transitions and the bulk jobs. Each way runs for a block, a row of its list,
an entry with and without languages, a single collection and the settings, where they have it, and what the field holds
afterwards must be the same everywhere. A way that takes a new value gets every one of them; a way that carries stored
values gets those that creating an entry took, and must leave them as they are.

`layers/core/server/__fixtures__/input-ways/` holds its parts:

- `ways.ts` has an entry for each way. The test fails when the preset derives a pipeline that carries values and that no
  way runs, and when a module has a new writing step: `coverage.ts` says of each whether it carries the values of an
  entry, and which pipelines are left out for which reason.
- `known-differences.ts` lists where a field answers otherwise, with the values, the outcome and the reason, by the same
  rules as the list of the input fields above.

The run writes `input-ways-report/report.txt`, which has the same bytes for the same outcomes and ends with what it does
not cover. A field that `INPUT_FIELDS` gains is part of it with the next run and needs a value in `observe.ts`.

## Running against the events queue

Delivery works the same with direct event delivery and with the queue, but the timing differs: with the queue an event
is stored first and handled by a worker. `pnpm test:e2e:queue` runs the specs whose result depends on that path
(`index-files`, `mounts` and `export-removal` in `e2e/specs/flows/`) a second time against a server started with
`KESTREL_E2E_EVENTS_QUEUE=1`. It reuses the existing `playground/.output` and builds only when there is none; the CI
`e2e` job calls it after `pnpm test:e2e`. The list of specs is `QUEUE_SPECS` in `e2e/queue.ts`; Playwright's flags pass
through (`pnpm test:e2e:queue --headed`). The run uses `--project flows`, which runs the `fresh` project again as its
dependency; the file filter does not apply to it, so the whole `fresh` suite is part of the queue run (about 45 seconds).

## Running with the fonts of the CI runner

The `e2e` CI job runs on `ubuntu-latest` without a container, where the system fonts are DejaVu; a local run uses the
host's fonts, and the Playwright image of the visual suite has others, so text measures differently and a reflow
check can pass locally and fail in CI. `pnpm test:e2e:ci-fonts` builds `e2e/Containerfile.ci-fonts`, the pinned
visual image plus `fonts-dejavu-core` and a fontconfig that prefers DejaVu for `sans-serif`, `system-ui`, `serif`
and `monospace`, and runs the `fresh` and `flows` projects in it like `pnpm test:e2e:visual` runs `visual`. It needs
podman and network access for the first image build; Playwright's flags pass through
(`pnpm test:e2e:ci-fonts -g reflow`). The visual image and its baselines are unchanged.

## Layout

- `e2e/playwright.config.ts` — Chromium, German admin locale, 1440 × 900, trace and screenshot kept
  on failure. The `webServer` entry runs `e2e/serve.ts`, which builds and starts the server; its log is
  `e2e/server.log`.
- `e2e/support/seed.ts` — the fixed content every run starts from: two images, published pages in
  German and English (one with a subpage, one holding the `blog` collection), a draft, a post, the
  settings of both locales, and an `editor` user without admin rights. `global-setup.ts` runs it and
  stores the admin and editor sessions, so specs start signed in with `test.use({ storageState })`.
- `examples/import-content.ts` — the example script of the consumer guide's "Importing content" section, with its own
  `tsconfig.json` that `pnpm typecheck` runs. `e2e/specs/flows/import-example.spec.ts` runs it twice against the seeded
  instance, checks that the second run changes nothing, and puts the settings, pages and media back.
- `e2e/support/fixtures.ts` — `seed` (the seeded ids), `adminApi` and `editorApi` (API clients on the
  stored sessions) and `visitor` (a request context without any session, for what the public sees).
- `e2e/fixtures/layer/` — a Nuxt layer with blocks only specs need (`Lists.vue`, two repeaters in one
  panel; `Fields.vue`, one field of every type; `Inputs.vue`, one field of every kind the admin edits, in the block and
  in the rows of its list; `Bounds.vue`, fields with a lower and an upper bound; `Trimmed.vue`, a field that drops
  spaces without a word, which the input specs must find).
  `e2e/serve.ts` builds the playground with it, except for the screenshot run.
- `e2e/support/editor.ts` — `save(page)` clicks Save, waits for the answer to the write request it
  started, requires a 2xx and waits until the Save button is disabled again. `submitSave(page)` returns
  the answer without judging it, for a save that is meant to fail.
- `e2e/support/control-lines.ts` — `controlLines(page, exceptions)` compares neighbours in every row of the open page:
  controls share their top and bottom edge, and text, badges, icons and checkboxes share the centre of the control
  beside them, also inside a button, a menu item and an option. `control-lines.spec.ts` runs it over all views of the
  admin and names every control that differs on purpose with the height it may have; an exception that no view needs
  any more fails the spec. A new view goes into its list.
- `e2e/specs/fresh/` — specs that read the seeded state unchanged: accessibility of the admin (axe, WCAG 2.2 AA)
  and of the public site (`site-accessibility.spec.ts`: axe on the home page, a German page, an English page and
  the 404 page in the light and the dark scheme, the skip link as first tab stop with and without focus,
  `main#site-main`, `html[lang]` and `aria-current="page"` in the navigation), the editor preview, Insights and the
  static export. `e2e/support/axe.ts` holds the shared `violations()` helper and the `WCAG_22_AA` tags.
- `e2e/specs/flows/` — specs that change content: sign-in and rights, pages and subpages, path
  conflicts and renames, collection mounts, media. The `flows` project runs after `fresh`.
- `e2e/specs/inputs/` — what an editor enters against what the request holds (see "The input fields"), a project of its
  own that `pnpm test:e2e` does not run.
- `e2e/specs/visual/` — the screenshot comparisons, a project of their own that no other project
  depends on. Besides the page list, editor and media library they show the delete dialogs and the upload
  panel in every phase (waiting and sending, variants being generated, done, failed, variants failed, session
  expired, cancelled, variants delayed), each in light and dark at 1440 and 390 px. The upload specs answer the
  upload and variant requests themselves, so a phase does not depend on timing.

The e2e server raises the login route's limit to 100 requests per minute and client address
(`KESTREL_PLAYGROUND_LOGIN_LIMIT`; the layer's default is 20). The global setup signs in the admin and the
editor once each, and the sign-in spec submits a wrong and a right password. Every other spec reuses the
stored sessions; a new spec that needs a session takes one of those, and
only a spec about signing in itself uses the form.

## Screenshots

Glyph rasterisation differs between distributions, so the baselines are only recorded and compared in
the Playwright image pinned by digest in `e2e/support/env.ts` (`VISUAL_IMAGE`), which the `visual` CI
job also runs in. Outside it the visual specs skip themselves. Locally, with podman:

```
pnpm test:e2e:visual
pnpm test:e2e:visual --update-snapshots   # after an intended visual change; review the diff before committing
```

The script builds the playground on the host and runs the `visual` project in the container with the
repository mounted at `/work`, using the host's `node_modules`. The container ships the browsers of
one Playwright release only, so `@playwright/test` and `playwright-core` (the peer of
`@axe-core/playwright`) are pinned to the image's exact version; `scripts/playwright-image.test.ts`
fails when the image, the CI job and the installed packages disagree. Moving to a newer Playwright
means changing the image tag and digest in `e2e/support/env.ts` and `.github/workflows/ci.yml` together
with both pins. The baselines live in
`e2e/specs/__screenshots__/`; a comparison allows at most 50 differing pixels. The preview iframe and
the host name in the editor's search preview are masked.

## When a run fails

The failing test's trace, screenshot and page snapshot are in `e2e/test-results/`; open a trace with
`pnpm exec playwright show-trace <trace.zip>`. In CI each job uploads `e2e/test-results`,
`e2e/playwright-report` and `e2e/server.log` as an artifact.

## Component catalogue

`pnpm storybook` starts Storybook on <http://localhost:6006> with a story for every component of
`layers/admin/app/components/ui`. `pnpm build-storybook` writes the static catalogue to `storybook-static/`, and
`pnpm storybook:axe` runs axe (WCAG 2.2 AA tags) over every story of that build in the light and the dark theme and
prints each violation and every story that failed to render; it exits non-zero when there is one. The run filters
nothing and currently exits 1 on accepted findings: the rule `aria-hidden-focus` in the open-menu stories (`Admin/UI/Menu`
and `Admin/UI/ActionMenu`, every story that opens the menu) and the rule `color-contrast` in `Admin/UI/Combobox / Disabled
Multiple`, both explained in the open-menu paragraph of [architecture.md](architecture.md) above **Admin CSS isolation**.
A violation of another rule or in another story is new.

- `stories/admin/ui/` holds the stories, one file per component, titled `Admin/UI/<Component>`. Each component gets
  the states it has as separate stories (normal, hover, pressed, focus, loading, disabled, read-only, error, selected
  and so on) and, where it helps, a `Matrix` story that shows them side by side; empty, long and many-entry content
  where it matters. `stories/support/states.ts` holds the helpers that force `:hover`, `:active` and `:focus-visible`
  through `storybook-addon-pseudo-states`.
- `.storybook/` holds the configuration. Stories render inside `.admin` next to the admin portal host, so the admin
  styles and the overlays apply as in the app. The toolbar switches the theme (light, dark) and the admin language
  (de, en) through the same cookie refs the admin reads, and the viewport (390, 768, 1280 and 1440 px). The a11y panel
  shows axe's result for the story on screen.
- Storybook runs on `@storybook/vue3-vite`, not on the Nuxt app: `.storybook/main.ts` maps the layer's `#kestrel*`
  aliases, `.storybook/nuxt-stubs.ts` stands in for the few Nuxt composables the kit uses (`useCookie`, `useState`,
  `useNuxtApp`, `useRouter`, `useRoute`, `navigateTo`, `<NuxtLink>`), and `.storybook/site-stubs.ts` for the modules the
  build writes from the site, as if it had no blocks and image sizes. There is no backend, so a story only shows states
  that need no API request.

Neither the stories nor the configuration are part of the npm package; `files` in `package.json` lists only the
layer, the CLI and the docs.

## Checking the layer against an unpublished kestrel

The layer takes its kestrel packages from the registry, so a change that needs a kestrel feature that is not
published yet cannot pass the regular jobs. The `kestrel-ref` workflow does it with the packages of any ref of the kestrel
repository. It is a workflow of its own, so a run of it never counts as a `ci` run of a commit. Start it by hand:

```
gh workflow run kestrel-ref.yml --ref <layer branch> -f kestrel_ref=<kestrel branch, tag or commit>
```

The workflow never runs on a push or a pull request, and `kestrel_ref` is required. It
checks out this repository into `web/` and kestrel into `kestrel/` (neither keeps the token), installs and builds
kestrel, packs every package of `kestrel/packages/` and runs `node scripts/kestrel-tarballs.mjs <directory>` in
`web/`. That script, in the job's working copy only, lists every packed `@michaelthielemann/kestrel*` package under
`overrides` with its tarball, adds one that no `package.json` lists (a package that is only a peer of another one;
pnpm takes such a package from the registry whatever `overrides` say) as a direct dependency, and excludes the scope
from `trustPolicy`. Ranges that are already listed stay, so the checks that read them keep working. The committed
`package.json`, `pnpm-workspace.yaml` and `pnpm-lock.yaml` stay as they are. The job then installs with
`pnpm install --no-frozen-lockfile`, regenerates the API types from kestrel's manifest (the committed file describes the published kestrel) and runs `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build` and
`pnpm build:packages`. `blockExoticSubdeps` stays on.

To run the same steps locally, pack the kestrel packages into a directory, copy this working tree and run the
script in the copy; never run it in the working tree you commit from.

## Lockfile

The committed `pnpm-lock.yaml` resolves the dependencies within the ranges of the `package.json` files and the
`overrides` in `pnpm-workspace.yaml`, and every CI job installs with `pnpm install --frozen-lockfile`. A
`pnpm install` on top of the committed lockfile keeps its old pins. The lockfile is resolved from scratch and audited
as part of each release, as step 1 of [RELEASING.md](../RELEASING.md) describes.
