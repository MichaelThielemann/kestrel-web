# Releasing

How to cut a release of this repository. `@michaelthielemann/kestrel-web` (the layer, workspace root),
`@michaelthielemann/kestrel-renderer-nuxt` (`packages/renderer-nuxt`) and `create-kestrel`
(`packages/create-kestrel`) are published together; the playground is private and never published.

1. Resolve the lockfile from scratch with
   `rm -rf node_modules playground/node_modules packages/*/node_modules pnpm-lock.yaml && pnpm install`, then
   run `pnpm audit` and `pnpm audit --prod`. Both report no advisory beyond the ids listed under
   `auditConfig.ignoreGhsas` in `pnpm-workspace.yaml`. An install on top of the existing lockfile keeps every
   version it already pins, advisories included, as long as that version still satisfies its range and the
   overrides. An installed `node_modules` does the same without a lockfile: pnpm reads its pins from
   `node_modules/.pnpm/lock.yaml`, and when nothing else changed it reports `Already up to date` and writes no
   `pnpm-lock.yaml` at all. The new lockfile goes into the release commit.
2. `pnpm format:check && pnpm lint && pnpm typecheck && pnpm test && pnpm build && pnpm build:packages`
3. `./scripts/smoke-consumer.sh` – packs both packages, installs the tarballs into a throwaway Nuxt app
   outside the workspace that extends the layer, builds it, boots it and requests a few pages. This is
   the only check that sees the published shape (`files`, peer dependencies, the layer under `node_modules`).
   The `smoke` workflow runs the same script on GitHub when started by hand (`workflow_dispatch`), and the
   `release` workflow runs it again on the tag before anything is built or published.
   `KESTREL_CREATE_E2E=1 pnpm exec vitest run packages/create-kestrel/scaffold.e2e.test.ts` is the second
   consumer check, and a condition of the release: it scaffolds a project from the current template of
   `create-kestrel`, installs it with the packed layer and renderer, runs `kestrel check` and `nuxt build`, boots
   the built server, publishes a page and expects `index.html` and `sitemap.xml` in the export. It resolves
   the project's other `@michaelthielemann/*` packages from the registry, so the `kestrel` version this layer
   needs has to be published first: release `kestrel`, then `kestrel-web`. The `scaffold` workflow runs the
   same test every night and on demand (`workflow_dispatch`).
4. `pnpm zap` (or `node scripts/zap-scan.mjs --out <dir>`) builds the playground for production and scans it with OWASP
   ZAP: the public site without a session, and the admin and its API signed in as the seeded administrator (a spider, the
   AJAX spider and the passive scan, plus the admin API requested route by route). The ZAP image is pinned by digest and
   run with Podman or Docker on host networking; only `127.0.0.1` is scanned. Add `--active` for a scan that also
   attacks; the
   administrator's scan first sends one valid request to the routes that write (JSON bodies and a multipart upload with the
   ids of seeded records), so that `--active` attacks their fields and not only the pages. `summary.json` lists per scan
   what the API answered (`answers`) and which attack rules ran to their end (`rules`): a scan that was mostly answered
   401, 403 or 429, or whose rules were cut short, proves little. `--active --minutes 15` lets every rule finish.
   The directory gets `summary.json` with every alert, plus the full JSON and HTML report of each scan. Every
   alert of risk Low or higher is fixed or recorded, with its reason, as an accepted risk before the release; none is
   silenced to get a clean run. Three accepted findings are filters in the script (`ACCEPTED`) and appear as `accepted` in
   `summary.json`: no Content-Security-Policy and no framing header on public pages, both the site's own task, and an
   admin policy without `style-src`, `form-action` and source lists. They hold for these addresses and this exact admin
   policy only; the same alert under `/api/`, or for another policy, stays a finding, and so does another variant, such as
   a malformed header or a policy that allows inline script. ZAP's report names no addresses for a filtered alert, so `accepted` lists them without. Run it again whenever anything but documentation, changelog and version numbers
   changed since the last scan. `pnpm test:uploads` (`node scripts/upload-abuse.mjs`) uploads hostile files to the same build as an
   administrator, as an account without media rights, without a session and with the cookie alone, and fails when one
   could run script on the site's origin, when a request without the right to upload stores a file, on a 5xx answer, or
   when the server dies or keeps the memory.
5. Bump `version` in `package.json` and `packages/renderer-nuxt/package.json`, turn `CHANGELOG.md`'s
   `## Unreleased` heading into the new version, and make sure `docs/` describes the released state —
   the docs carry no history, so anything that changed has to be rewritten there, not appended.
   `packages/create-kestrel` has its own version: bump it whenever the scaffolder or its template
   changed, and run `node scripts/create-kestrel-versions.mjs` so the ranges it writes into a
   scaffolded `package.json` follow the layer version of this release.
6. Commit, tag `v<version>`, push the commit and the tag.
7. The `release` workflow runs on the tag in five jobs:
   - `gate` (read-only token and `actions: read`, no id token) waits with `node scripts/wait-for-ci.mjs` until every
     `ci` workflow run of the tagged commit (pushes and manual runs; pull request runs do not count) has finished
     and fails when one did not succeed, when none appears within ten minutes or when one is still running after
     ninety. The commit and the tag usually arrive together, so the `ci` run starts a few seconds after the release
     run. A flaky job is re-run with `gh run rerun <id> --failed`, and the failed `release` run after it with
     `gh run rerun <id>`. `ci` also starts on pushes to `v[0-9]*` and `hotfix/**` branches and with `gh workflow run
     ci.yml --ref <branch>`, so a commit that is not on `main` can get a run before it is tagged.
     A hotfix branch cut from a release before the `gate` job carries neither the triggers nor the job: cherry-pick
     the commits that add them onto that line before its first release.
   - `smoke` (read-only token, no id token) checks out without keeping the token, installs and runs
     `./scripts/smoke-consumer.sh`. It installs its consumer without the lockfile and runs the code it
     resolves, so it shares no job with the build that packs the tarballs. `build` waits for it.
   - `scaffold` (read-only token, no id token, after `gate`, in parallel with `smoke` and `build`) checks out without
     keeping the token, installs, runs `pnpm build:packages` and then the scaffold test from step 3. The test
     resolves a project without a lockfile and runs the install scripts and the build of what it resolves, so it
     shares no job with the build that packs the tarballs and uploads no artifact. `publish` waits for it.
   - `build` (read-only token, no id token, after `gate` and `smoke`) checks out without keeping the token, installs, verifies
     that the tag matches the root package version and that the scaffolder pins this workspace's
     versions, repeats lint, typecheck, tests, the playground build and `build:packages`, and packs the
     release with `node scripts/release.mjs plan`: the layer and the renderer must carry the tag version;
     `create-kestrel` is part of the release when its version is not on the registry yet, and is left
     out when that version is on the registry with exactly the content of this checkout; any other
     content under an existing version stops the build (bump its version). The tarballs, `release.json`
     and `SHA512SUMS` go up as the `release-artifacts` artifact. No dependency cache is restored
     anywhere in the release.
   - `publish` needs `build` and `scaffold` and runs in the GitHub environment `release`, the only place with
     `id-token: write`. It installs nothing: it downloads the artifact, checks every tarball against its
     checksums and the tag, and `node scripts/release.mjs publish` runs `pnpm publish <tarball>
     --provenance --tag <dist-tag>` for each one. The registry is asked about every package first: a version that
     is already on the registry with different content stops the job before anything is published;
     one whose registry integrity equals the artifact's is left alone, so re-running a failed
     `publish` job finishes the release. A package that is not on the registry at all stops the job as well, with
     its name, because it cannot have a trusted publisher yet; the placeholder described below comes first. The same checks
     run in a dry run. The dist-tag is `latest`, or `next` for a version with a prerelease part. A
     version below the published `latest` never moves `latest`: one of an older major goes under `release-<major>.x`, and
     one of the same major as `latest` stops the job before anything is published. The job also stops when the version would move `next` or `release-<major>.x` backwards. npm may set `latest` on a package's very
     first publish whatever `--tag` says; the first release of a new package is the one to watch for that. `create-kestrel` takes the dist-tag of the run.

   Trusted publishing (OIDC, no token): every package needs a trusted publisher on npmjs.com for this
   repository, the workflow file `release.yml` and the environment `release`. The environment has
   required reviewers and admits only `v*` tags, so a release waits for approval before anything is
   published. A package that does not exist on npm yet cannot have a trusted publisher, and the
   release refuses a version that is already on npm with other content, so a new package is never
   published at its release version from a terminal. Before the tag, publish a `0.0.0` placeholder of
   it by hand and trust the workflow, then let the tag publish the real version with provenance:

   ```
   mkdir -p /tmp/placeholder && cd /tmp/placeholder
   printf '%s\n' '{"name":"<name>","version":"0.0.0","description":"Placeholder; the first release is <version>"}' > package.json
   printf '%s\n' 'Placeholder; the first release is <version>.' > README.md
   npm publish --access public
   npm trust github <name> --repo MichaelThielemann/kestrel-web --file release.yml --env release --allow-publish --yes
   ```

   The checksums in the artifact protect the hand-over from `build` to `publish`, not the build
   itself: what `build` packs is what gets published, so the approval of the `release` environment is
   the point to look at the run before anything reaches npm.

`workspace:^` on the renderer is rewritten to the real range by pnpm on pack. pnpm itself is pinned,
with its hash, by `packageManager` in `package.json`; the workflows take it from there.
