# playground

The reference consumer of the `kestrel-web` layer, used for local development: `pnpm dev` from the
repo root runs this app, and `pnpm test`'s component project boots it.

It is the smallest complete app on the layer — `nuxt.config.ts` (which extends `..` instead of the
published package), `kestrel.config.ts`, `shared/model.ts`, `shared/collections-ui.ts`,
`shared/block-tags.ts`, `app/blocks/*.vue` and `app/image-sizes.ts`. It needs neither
`kestrel.modules.ts` nor a `pipelines/` directory, because every module it configures is a standard
one and it adds no pipelines of its own; `../docs/consuming-kestrel-web.md` explains what each file
does and when those two optional files become necessary.

`KESTREL_PLAYGROUND_EVENTS_QUEUE=1` in the server's environment adds the `eventsQueue` feature at start,
so one build runs with either event delivery module; the static export test uses it for its queue run.
`KESTREL_PLAYGROUND_IDLE_TIMEOUT=<seconds>` sets `session.idleTimeoutSeconds` (at least 120), so the admin warns
before an idle session ends; it needs an `authn-multi` that knows the setting.
`KESTREL_PLAYGROUND_TRANSFER=1` adds the `transfer` feature, and with it `eventsQueue`, which it needs.
`KESTREL_PLAYGROUND_AUDIT_CHANGES=1` sets `audit: { recordChanges: true }`, so the audit log also records deletions and site-wide changes.
`KESTREL_PLAYGROUND_LAST_WRITE_WINS=1` names every collection and `media` in `lastWriteWins`, so a write needs no `expectedUpdatedAt`; the security scan attacks the stored fields with it.
`KESTREL_PLAYGROUND_FIELD_GRANTS=1` adds the role `contributor`, which sees pages, posts, the team, files and accounts only in part (`shared/field-grants.ts`).
`KESTREL_PLAYGROUND_USER_MANAGER=1` adds the roles `manager`, which manages users without full rights, and `author`.
`KESTREL_PLAYGROUND_INPUTS=1` adds the collection `inputs`, one field of every kind the admin edits (`shared/inputs.ts`).
