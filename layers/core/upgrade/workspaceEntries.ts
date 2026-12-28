/** An `overrides` entry a project's `pnpm-workspace.yaml` needs for the build toolchain the layer pulls in. */
export interface WorkspaceOverride {
  /** The override's key, such as `glob@13`. */
  selector: string
  /** The range pnpm resolves the selected package to instead. */
  range: string
  /** The override is no longer needed once every version of `package` the lockfile resolves reaches `version`. */
  obsoleteWhen?: { package: string; version: string }
}

/** An advisory the project's `auditConfig.ignoreGhsas` lists, and the date by which the exception is reviewed. */
export interface AuditException {
  ghsa: string
  /** `YYYY-MM-DD`; after this day `kestrel upgrade check` reports the exception as due for review. */
  reviewBy: string
}

/** The entries `create-kestrel` writes into a new project's `pnpm-workspace.yaml` that `kestrel upgrade` carries into an existing one. */
export interface WorkspaceEntries {
  overrides: readonly WorkspaceOverride[]
  auditExceptions: readonly AuditException[]
  /** The lowest `nuxt` release the layer runs on, whose toolchain the overrides cover. */
  nuxtFloor: string
}

/** The `overrides` and `auditConfig` entries of the `create-kestrel` template's `pnpm-workspace.yaml`, with when each stops being needed. */
export const WORKSPACE_ENTRIES: WorkspaceEntries = {
  overrides: [
    { selector: 'glob@13', range: '^14.0.2', obsoleteWhen: { package: '@vercel/nft', version: '1.11.2' } },
    { selector: 'minimatch@10', range: '^11.0.1', obsoleteWhen: { package: 'readdir-glob', version: '4.0.0' } },
    { selector: '@mapbox/node-pre-gyp>tar', range: '^8.0.2' },
  ],
  auditExceptions: [{ ghsa: 'GHSA-gcqx-w48m-w2h4', reviewBy: '2027-02-13' }],
  nuxtFloor: '4.7.1',
}
