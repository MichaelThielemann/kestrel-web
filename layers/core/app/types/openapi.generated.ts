// This file is generated. Do not edit by hand.
// Regenerate with `pnpm generate:api-types`.

export interface paths {
    "/_search/{file}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Answer the search index file params.file, `<locale>.json` of a delivered locale, as the last export stored it, as application/json with its sha256 as ETag and `cache-control: no-cache`; no permission check (the file is public) and it never starts an export → Keep only the indexFile fields the caller may see: anonymousFields.indexFile without an identity or a configured role; otherwise everything when one of its roles has no field grant for indexFile, else the union of its roles' grants and the anonymous one */
        get: operations["serveSearchIndex"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/blog": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission blog.manage → List blog → Add _paths (locale → path) to the blog result, every valid path including drafts */
        get: operations["listAllBlog"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/blog/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission blog.manage → One blog document → Add _paths (locale → path) to the blog result, every valid path including drafts */
        get: operations["readAnyBlog"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/blog/{id}/revisions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission blog.manage → Revisions of one blog document and locale, newest first and without snapshots */
        get: operations["blogRevisions"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/blog/{id}/revisions/{revisionId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission blog.manage → One revision of a blog document including its snapshot and, where the content model is known, the dry run of its restore under `restore` */
        get: operations["blogRevision"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission blog.write → Name a blog revision, or clear its name with null; a labelled revision is never pruned */
        patch: operations["labelBlogRevision"];
        trace?: never;
    };
    "/admin/blog/{id}/revisions/{revisionId}/restore": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission blog.write → Put a blog revision's snapshot into the body, so the steps behind it save it like any other write and branch the history at that revision; fields the model has dropped since are left out → Run the blog revision a restore put into the body through every migration of blog applied since that revision was recorded, in config order, and write the result to body and payload → Validate payload field blog.body against its JSON Schema → Sanitize HTML at format:"html" positions of payload field blog.body → Validate payload field blog.body against its JSON Schema → Validate payload field blog.days against its JSON Schema → Validate payload field blog.doors against its JSON Schema → Validate payload field blog.hours against its JSON Schema → Validate payload field blog.period against its JSON Schema → Validate payload field blog.zone against its JSON Schema → Referenced ids of blog must exist, and a referenced media file must have a type its field accepts → Before a content write of blog: refuse a change of the workflow state, keep the stored state on a restore or an import, start a migrated document in the file's state only where the job's creator may move it there and report every state not kept, put a document or translation back from the trash in its state only where the caller may move it there, and refuse to remove a live translation → Update a blog → Record the saved blog document from the result as a revision; its parent is the head, or the revision a restore put on the context → Index the references of a blog document → Index external links of blog → Queue event "blog.restored" for the subscribed handler pipelines; the worker delivers it after this run → Recompute the public paths of the saved blog (result.id, else params.id) and of every document whose path depends on it; last step of the write's atomic group → After the write's atomic group: patches the in-memory path table from the committed rows and raises site.pathsMoved; never fails the run → Deliver the events this run queued, before the response; whatever is left over stays for the worker (adds `_events` to the result) → Add what the restore of this run left out to the result as `restore`; without a known content model the result stays as it is */
        post: operations["restoreBlogRevision"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/blog/{id}/transitions/finish": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission blog.write → Refuse the run unless the stored blog still has the updatedAt the caller read; writes nothing → Run the transition named by ?transition= on a blog document: check staleness, state and conditions, write the state, record the history entry under _workflow → Record the saved blog document from the result as a revision; its parent is the head, or the revision a restore put on the context → Queue event "blog.updated" for the subscribed handler pipelines; the worker delivers it after this run → Recompute the public paths of the saved blog (result.id, else params.id) and of every document whose path depends on it; last step of the write's atomic group → After the write's atomic group: patches the in-memory path table from the committed rows and raises site.pathsMoved; never fails the run → Deliver the events this run queued, before the response; whatever is left over stays for the worker (adds `_events` to the result) */
        post: operations["transitionBlogFinish"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/blog/{id}/transitions/publish": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission blog.publish → Refuse the run unless the stored blog still has the updatedAt the caller read; writes nothing → Run the transition named by ?transition= on a blog document: check staleness, state and conditions, write the state, record the history entry under _workflow → Record the saved blog document from the result as a revision; its parent is the head, or the revision a restore put on the context → Queue event "blog.updated" for the subscribed handler pipelines; the worker delivers it after this run → Recompute the public paths of the saved blog (result.id, else params.id) and of every document whose path depends on it; last step of the write's atomic group → After the write's atomic group: patches the in-memory path table from the committed rows and raises site.pathsMoved; never fails the run → Deliver the events this run queued, before the response; whatever is left over stays for the worker (adds `_events` to the result) */
        post: operations["transitionBlogPublish"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/blog/{id}/transitions/publish/schedule": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission blog.publish → Plan the transition named by ?transition= on a blog document for a later time, replacing an earlier plan of it */
        put: operations["scheduleTransitionBlogPublish"];
        post?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission blog.publish → Remove the plan of the transition named by ?transition= on a blog document */
        delete: operations["unscheduleTransitionBlogPublish"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/blog/{id}/transitions/reopen": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission blog.write → Refuse the run unless the stored blog still has the updatedAt the caller read; writes nothing → Run the transition named by ?transition= on a blog document: check staleness, state and conditions, write the state, record the history entry under _workflow → Record the saved blog document from the result as a revision; its parent is the head, or the revision a restore put on the context → Queue event "blog.updated" for the subscribed handler pipelines; the worker delivers it after this run → Recompute the public paths of the saved blog (result.id, else params.id) and of every document whose path depends on it; last step of the write's atomic group → After the write's atomic group: patches the in-memory path table from the committed rows and raises site.pathsMoved; never fails the run → Deliver the events this run queued, before the response; whatever is left over stays for the worker (adds `_events` to the result) */
        post: operations["transitionBlogReopen"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/blog/{id}/transitions/unpublish": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission blog.publish → Refuse the run unless the stored blog still has the updatedAt the caller read; writes nothing → Run the transition named by ?transition= on a blog document: check staleness, state and conditions, write the state, record the history entry under _workflow → Record the saved blog document from the result as a revision; its parent is the head, or the revision a restore put on the context → Queue event "blog.updated" for the subscribed handler pipelines; the worker delivers it after this run → Recompute the public paths of the saved blog (result.id, else params.id) and of every document whose path depends on it; last step of the write's atomic group → After the write's atomic group: patches the in-memory path table from the committed rows and raises site.pathsMoved; never fails the run → Deliver the events this run queued, before the response; whatever is left over stays for the worker (adds `_events` to the result) */
        post: operations["transitionBlogUnpublish"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/blog/{id}/transitions/unpublish/schedule": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission blog.publish → Plan the transition named by ?transition= on a blog document for a later time, replacing an earlier plan of it */
        put: operations["scheduleTransitionBlogUnpublish"];
        post?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission blog.publish → Remove the plan of the transition named by ?transition= on a blog document */
        delete: operations["unscheduleTransitionBlogUnpublish"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/blog/{id}/workflow": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission blog.manage → The workflow state of a blog document and locale, the transitions it allows for the caller and its schedules */
        get: operations["blogWorkflow"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/blog/{id}/workflow/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission blog.manage → The transitions of a blog document and locale, newest first */
        get: operations["blogWorkflowHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/blog/path-preview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission blog.write → The public path a blog would get for payload { id?, locale?, slug, parent? }, whether it is reachable and what keeps the path from being served; writes nothing */
        post: operations["previewBlogPath"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/blog/trash": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission blog.write → One page of the blog trash, newest first: a deleted document, with the entries of its other locales, or a translation removed from a document */
        get: operations["listBlogTrash"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/blog/trash/{entry}/restore": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission blog.write → Put the document entry of params.entry into the body and set params.id to its document, so the steps behind it write it back like a save; the entry stays until content.dropTrash → Compare a blog to import with the stored document of params.id, else with the one holding the same value in a unique field, and write the verdict to importCheck; writes nothing else → The public path a blog entry to import would get, from its slug, parent and locale as site.previewPath computes it, and what blocks it, written to importCheck.path; a taken, reserved or locale path also sets importCheck.status to conflict (reason path). Writes nothing else → Refuse to write back the entry of params.entry when importCheck names a conflict (a taken or reserved public path, a value that must be unique), or, for a deleted document, when it exists again; with the argument liveField and live, also a document, or a translation of a document, whose liveField holds live, and with always every document and translation, unless the request carries confirmed → Validate payload field blog.body against its JSON Schema → Sanitize HTML at format:"html" positions of payload field blog.body → Validate payload field blog.body against its JSON Schema → Validate payload field blog.days against its JSON Schema → Validate payload field blog.doors against its JSON Schema → Validate payload field blog.hours against its JSON Schema → Validate payload field blog.period against its JSON Schema → Validate payload field blog.zone against its JSON Schema → Referenced ids of blog must exist, and a referenced media file must have a type its field accepts → Before a content write of blog: refuse a change of the workflow state, keep the stored state on a restore or an import, start a migrated document in the file's state only where the job's creator may move it there and report every state not kept, put a document or translation back from the trash in its state only where the caller may move it there, and refuse to remove a live translation → Create a blog under params.id, which must be a lower-case UUID; otherwise exactly content.create → Remove the blog entry of params.entry once it is written back, and put back the translation state the locale had when it was trashed; the entries of a restored document's other locales stay as translations to restore → Record the saved blog document from the result as a revision; its parent is the head, or the revision a restore put on the context → Index the references of a blog document → Index external links of blog → Queue event "blog.restoredFromTrash" for the subscribed handler pipelines; the worker delivers it after this run → Recompute the public paths of the saved blog (result.id, else params.id) and of every document whose path depends on it; last step of the write's atomic group → After the write's atomic group: patches the in-memory path table from the committed rows and raises site.pathsMoved; never fails the run → Deliver the events this run queued, before the response; whatever is left over stays for the worker (adds `_events` to the result) */
        post: operations["restoreBlogFromTrash"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/blog/trash/{entry}/restore-translation": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission blog.write → Put the translation entry of params.entry into the body and set params.id to its document, so the steps behind it write it back like a save; the entry stays until content.dropTrash → Refuse to write back the entry of params.entry when importCheck names a conflict (a taken or reserved public path, a value that must be unique), or, for a deleted document, when it exists again; with the argument liveField and live, also a document, or a translation of a document, whose liveField holds live, and with always every document and translation, unless the request carries confirmed → Validate payload field blog.body against its JSON Schema → Sanitize HTML at format:"html" positions of payload field blog.body → Validate payload field blog.body against its JSON Schema → Validate payload field blog.days against its JSON Schema → Validate payload field blog.doors against its JSON Schema → Validate payload field blog.hours against its JSON Schema → Validate payload field blog.period against its JSON Schema → Validate payload field blog.zone against its JSON Schema → Referenced ids of blog must exist, and a referenced media file must have a type its field accepts → Before a content write of blog: refuse a change of the workflow state, keep the stored state on a restore or an import, start a migrated document in the file's state only where the job's creator may move it there and report every state not kept, put a document or translation back from the trash in its state only where the caller may move it there, and refuse to remove a live translation → Update a blog → Remove the blog entry of params.entry once it is written back, and put back the translation state the locale had when it was trashed; the entries of a restored document's other locales stay as translations to restore → Record the saved blog document from the result as a revision; its parent is the head, or the revision a restore put on the context → Index the references of a blog document → Index external links of blog → Queue event "blog.updated" for the subscribed handler pipelines; the worker delivers it after this run → Recompute the public paths of the saved blog (result.id, else params.id) and of every document whose path depends on it; last step of the write's atomic group → After the write's atomic group: patches the in-memory path table from the committed rows and raises site.pathsMoved; never fails the run → Deliver the events this run queued, before the response; whatever is left over stays for the worker (adds `_events` to the result) */
        post: operations["restoreBlogTranslationFromTrash"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/blog/trash/empty": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission blog.delete → Select every blog trash entry into result.entries for content.purgeTrash → Drop the revisions of the blog documents and locales a select step of the content trash put in result.entries, each unless the document, in that locale, is stored again → Delete the blog entries a select step put in result.entries for good, and answer their ids in result.ids */
        post: operations["emptyBlogTrash"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/blog/trash/purge": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission blog.delete → Select the blog trash entries of body.ids, and those of the other locales of each deleted document among them, into result.entries for content.purgeTrash, reporting the unknown ids in result.skipped → Drop the revisions of the blog documents and locales a select step of the content trash put in result.entries, each unless the document, in that locale, is stored again → Delete the blog entries a select step put in result.entries for good, and answer their ids in result.ids */
        post: operations["purgeBlogTrash"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/events/{id}/abandon": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission system.manage → Move the pending or running event named by params.id to the dead-letter state, where events.retryDead can requeue it */
        post: operations["eventsAbandon"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/events/dead": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission system.manage → Dead-letter events, most recently failed first */
        get: operations["eventsDead"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/events/dead/{id}/retry": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission system.manage → Requeue the dead-letter event named by params.id */
        post: operations["eventsRetryOne"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/events/delivery": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission system.manage → Dead-letter rows of the queue across every process: deliveries that used up maxAttempts and wait for events.retryDead */
        get: operations["eventsDeliveryStatus"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/events/retry": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission system.manage → Requeue every dead-letter event except those whose abandoned run is still going in this process; skipped counts those */
        post: operations["eventsRetryDead"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/events/running": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission system.manage → Events a worker claimed and has not finished, across every process, oldest lock first; startedAt is null while the run has not started */
        get: operations["eventsRunning"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/events/status": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission system.manage → Queue counters per state, the oldest pending event, the worker state of this process, and pending/running/oldestPendingAt per configured lane; blocked names a run of this process past runTimeoutSeconds that holds up the main loop or a lane */
        get: operations["eventsQueueStatus"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/images/prune": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission images.manage → Delete the variants of sizes that are no longer declared together with their paths (blob, row, public copy and retired paths), which then answer 404 */
        post: operations["pruneImages"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/images/retry-failed": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission images.manage → Put every variant that gave up after maxAttempts back to pending with a fresh attempt budget – all of them, or one media item's (id from params.id or payload.id) – and start the work that regenerates them */
        post: operations["retryFailedImages"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/images/sizes": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission images.read → Effective sizes (defaults/config merged with the sizes registered in this process) */
        get: operations["listImageSizes"];
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission images.write → Replace the sizes registered by this instance – code-declared sizes are held in memory, never stored */
        put: operations["registerImageSizes"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/images/status": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission images.read → Sizes with usage/variant counts, current job, the variants that gave up with their last error, and sizes whose variants are left over from a size the code no longer declares */
        get: operations["imagesStatus"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/images/sync": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission images.manage → Start a sync job, or resume a paused/error/stale one */
        post: operations["syncImages"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/inbox": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → The caller's messages that have not expired, newest first, with the total and the unread count; only the signed-in caller's own, whatever the request names */
        get: operations["inboxMessages"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/inbox/read": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Mark the caller's messages named in `ids`, or every one with `all: true`, as read; only the signed-in caller's own, whatever the request names. Ids of other users' messages change nothing */
        post: operations["markInboxRead"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/inbox/remove": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Delete the caller's messages named in `ids`, or every one with `all: true`, at once and for good; only the signed-in caller's own, whatever the request names. Ids of other users' messages change nothing */
        post: operations["removeInboxMessages"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/inbox/unread": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → How many of the caller's messages are unread and have not expired; only the signed-in caller's own, whatever the request names */
        get: operations["inboxUnread"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/insights/manifest": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission insights.read → The static manifest of this instance: modules, contracts, config schemas, steps, pipelines, triggers and boot warnings */
        get: operations["insightsManifest"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/insights/stats": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission insights.read → Live counters of this process: runs, pipelines, steps, events, and the most recent failed runs */
        get: operations["insightsStats"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/links/broken": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission pages.manage → Broken links; with reportVerb only those of collections the caller may <fromType>.<reportVerb> */
        get: operations["brokenLinks"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/links/rebuild": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission pages.manage → Rebuild the link index */
        post: operations["rebuildLinks"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/media/export": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission media.manage → Copy every ready media item to /var/lib/kestrel/export/<folder>/<filename> → Copy every done variant of a ready, not hidden media item to /var/lib/kestrel/export/<folder>/<filename>.<size>.<ext> */
        post: operations["exportMedia"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/media/reconcile": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission media.manage → Compare the blobs under the media prefix with the media_items rows; with `delete` also removes blobs that no row points at (rows are never deleted, nor the 5.x-layout blobs listed in legacyKeys) */
        post: operations["reconcileMediaReport"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/media/reconcile/delete": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission media.manage → Like media.reconcile, but always deletes the orphan blobs – the deletion is in the pipeline, not in the request */
        post: operations["reconcileMediaDelete"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/media/repair-public": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission media.manage → Reconcile the public copies of every ready item's original with the stored items: fail abandoned uploads, finish interrupted deletes, write missing or mismatched copies, and remove copies of failed, trashed or deleted items and foreign files, re-reading an item before its copy goes (adds _publicMedia: { written, removed, missing } to the result) → Reconcile the public copies of every ready item's variants and retired paths with the stored rows: place missing sizes, write missing or mismatched copies, and remove copies of deleted or hidden items and foreign files (adds _publicVariants: { written, removed, planned, missing } to the result) */
        post: operations["repairPublicMedia"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/media/strip-stored": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission media.manage → Remove the metadata (EXIF with GPS, XMP, IPTC, comments, embedded thumbnails) from the stored JPEG, PNG, WebP and GIF originals that were stored with it, as an upload does with stripImageMetadata on: the blob and the public copy are rewritten, size and checksum are recorded and the earlier checksum goes to sourceChecksum. Only ready items are looked at; an item that has no such metadata is left alone, so running it again changes nothing; one that cannot be cleaned is named in failed, and a failure for one item does not stop the others. Looks at one page of the library in id order, 100 items or limit (next is the after of the following request, null at the end). Refuses with 409 while stripImageMetadata is off → Queue event "media.updated" for the subscribed handler pipelines; the worker delivers it after this run → Deliver the events this run queued, before the response; whatever is left over stays for the worker (adds `_events` to the result) */
        post: operations["stripStoredMedia"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/migrations": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission migrations.manage → Applied migrations (ledger, oldest first) and still-pending migrations (config order) */
        get: operations["listMigrations"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/migrations/apply": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission migrations.manage → Apply every pending migration; body.dry === true reports the changes without writing */
        post: operations["applyMigrations"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/pages": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission pages.manage → List pages → Add _paths (locale → path) to the pages result, every valid path including drafts */
        get: operations["listAllPages"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/pages/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission pages.manage → One pages document → Add _paths (locale → path) to the pages result, every valid path including drafts */
        get: operations["readAnyPage"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/pages/{id}/revisions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission pages.manage → Revisions of one pages document and locale, newest first and without snapshots */
        get: operations["pageRevisions"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/pages/{id}/revisions/{revisionId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission pages.manage → One revision of a pages document including its snapshot and, where the content model is known, the dry run of its restore under `restore` */
        get: operations["pageRevision"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission pages.write → Name a pages revision, or clear its name with null; a labelled revision is never pruned */
        patch: operations["labelPageRevision"];
        trace?: never;
    };
    "/admin/pages/{id}/revisions/{revisionId}/restore": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission pages.write → Put a pages revision's snapshot into the body, so the steps behind it save it like any other write and branch the history at that revision; fields the model has dropped since are left out → Run the pages revision a restore put into the body through every migration of pages applied since that revision was recorded, in config order, and write the result to body and payload → Validate payload field pages.body against its JSON Schema → Sanitize HTML at format:"html" positions of payload field pages.body → Validate payload field pages.body against its JSON Schema → Validate payload field pages.accent against its JSON Schema → Referenced ids of pages must exist, and a referenced media file must have a type its field accepts → Before a content write of pages: refuse a change of the workflow state, keep the stored state on a restore or an import, start a migrated document in the file's state only where the job's creator may move it there and report every state not kept, put a document or translation back from the trash in its state only where the caller may move it there, and refuse to remove a live translation → Update a pages → Record the saved pages document from the result as a revision; its parent is the head, or the revision a restore put on the context → Index the references of a pages document → Index external links of pages → Queue event "page.restored" for the subscribed handler pipelines; the worker delivers it after this run → Recompute the public paths of the saved pages (result.id, else params.id) and of every document whose path depends on it; last step of the write's atomic group → After the write's atomic group: patches the in-memory path table from the committed rows and raises site.pathsMoved; never fails the run → Deliver the events this run queued, before the response; whatever is left over stays for the worker (adds `_events` to the result) → Add what the restore of this run left out to the result as `restore`; without a known content model the result stays as it is */
        post: operations["restorePageRevision"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/pages/{id}/transitions/finish": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission pages.write → Refuse the run unless the stored pages still has the updatedAt the caller read; writes nothing → Run the transition named by ?transition= on a pages document: check staleness, state and conditions, write the state, record the history entry under _workflow → Record the saved pages document from the result as a revision; its parent is the head, or the revision a restore put on the context → Queue event "page.updated" for the subscribed handler pipelines; the worker delivers it after this run → Recompute the public paths of the saved pages (result.id, else params.id) and of every document whose path depends on it; last step of the write's atomic group → After the write's atomic group: patches the in-memory path table from the committed rows and raises site.pathsMoved; never fails the run → Deliver the events this run queued, before the response; whatever is left over stays for the worker (adds `_events` to the result) */
        post: operations["transitionPageFinish"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/pages/{id}/transitions/publish": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission pages.publish → Refuse the run unless the stored pages still has the updatedAt the caller read; writes nothing → Run the transition named by ?transition= on a pages document: check staleness, state and conditions, write the state, record the history entry under _workflow → Record the saved pages document from the result as a revision; its parent is the head, or the revision a restore put on the context → Queue event "page.updated" for the subscribed handler pipelines; the worker delivers it after this run → Recompute the public paths of the saved pages (result.id, else params.id) and of every document whose path depends on it; last step of the write's atomic group → After the write's atomic group: patches the in-memory path table from the committed rows and raises site.pathsMoved; never fails the run → Deliver the events this run queued, before the response; whatever is left over stays for the worker (adds `_events` to the result) */
        post: operations["transitionPagePublish"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/pages/{id}/transitions/publish/schedule": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission pages.publish → Plan the transition named by ?transition= on a pages document for a later time, replacing an earlier plan of it */
        put: operations["scheduleTransitionPagePublish"];
        post?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission pages.publish → Remove the plan of the transition named by ?transition= on a pages document */
        delete: operations["unscheduleTransitionPagePublish"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/pages/{id}/transitions/reopen": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission pages.write → Refuse the run unless the stored pages still has the updatedAt the caller read; writes nothing → Run the transition named by ?transition= on a pages document: check staleness, state and conditions, write the state, record the history entry under _workflow → Record the saved pages document from the result as a revision; its parent is the head, or the revision a restore put on the context → Queue event "page.updated" for the subscribed handler pipelines; the worker delivers it after this run → Recompute the public paths of the saved pages (result.id, else params.id) and of every document whose path depends on it; last step of the write's atomic group → After the write's atomic group: patches the in-memory path table from the committed rows and raises site.pathsMoved; never fails the run → Deliver the events this run queued, before the response; whatever is left over stays for the worker (adds `_events` to the result) */
        post: operations["transitionPageReopen"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/pages/{id}/transitions/unpublish": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission pages.publish → Refuse the run unless the stored pages still has the updatedAt the caller read; writes nothing → Run the transition named by ?transition= on a pages document: check staleness, state and conditions, write the state, record the history entry under _workflow → Record the saved pages document from the result as a revision; its parent is the head, or the revision a restore put on the context → Queue event "page.updated" for the subscribed handler pipelines; the worker delivers it after this run → Recompute the public paths of the saved pages (result.id, else params.id) and of every document whose path depends on it; last step of the write's atomic group → After the write's atomic group: patches the in-memory path table from the committed rows and raises site.pathsMoved; never fails the run → Deliver the events this run queued, before the response; whatever is left over stays for the worker (adds `_events` to the result) */
        post: operations["transitionPageUnpublish"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/pages/{id}/transitions/unpublish/schedule": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission pages.publish → Plan the transition named by ?transition= on a pages document for a later time, replacing an earlier plan of it */
        put: operations["scheduleTransitionPageUnpublish"];
        post?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission pages.publish → Remove the plan of the transition named by ?transition= on a pages document */
        delete: operations["unscheduleTransitionPageUnpublish"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/pages/{id}/workflow": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission pages.manage → The workflow state of a pages document and locale, the transitions it allows for the caller and its schedules */
        get: operations["pageWorkflow"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/pages/{id}/workflow/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission pages.manage → The transitions of a pages document and locale, newest first */
        get: operations["pageWorkflowHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/pages/path-preview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission pages.write → The public path a pages would get for payload { id?, locale?, slug, parent? }, whether it is reachable and what keeps the path from being served; writes nothing */
        post: operations["previewPagePath"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/pages/trash": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission pages.write → One page of the pages trash, newest first: a deleted document, with the entries of its other locales, or a translation removed from a document */
        get: operations["listPagesTrash"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/pages/trash/{entry}/restore": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission pages.write → Put the document entry of params.entry into the body and set params.id to its document, so the steps behind it write it back like a save; the entry stays until content.dropTrash → Compare a pages to import with the stored document of params.id, else with the one holding the same value in a unique field, and write the verdict to importCheck; writes nothing else → The public path a pages entry to import would get, from its slug, parent and locale as site.previewPath computes it, and what blocks it, written to importCheck.path; a taken, reserved or locale path also sets importCheck.status to conflict (reason path). Writes nothing else → Refuse to write back the entry of params.entry when importCheck names a conflict (a taken or reserved public path, a value that must be unique), or, for a deleted document, when it exists again; with the argument liveField and live, also a document, or a translation of a document, whose liveField holds live, and with always every document and translation, unless the request carries confirmed → Validate payload field pages.body against its JSON Schema → Sanitize HTML at format:"html" positions of payload field pages.body → Validate payload field pages.body against its JSON Schema → Validate payload field pages.accent against its JSON Schema → Referenced ids of pages must exist, and a referenced media file must have a type its field accepts → Before a content write of pages: refuse a change of the workflow state, keep the stored state on a restore or an import, start a migrated document in the file's state only where the job's creator may move it there and report every state not kept, put a document or translation back from the trash in its state only where the caller may move it there, and refuse to remove a live translation → Create a pages under params.id, which must be a lower-case UUID; otherwise exactly content.create → Remove the pages entry of params.entry once it is written back, and put back the translation state the locale had when it was trashed; the entries of a restored document's other locales stay as translations to restore → Record the saved pages document from the result as a revision; its parent is the head, or the revision a restore put on the context → Index the references of a pages document → Index external links of pages → Queue event "page.restoredFromTrash" for the subscribed handler pipelines; the worker delivers it after this run → Recompute the public paths of the saved pages (result.id, else params.id) and of every document whose path depends on it; last step of the write's atomic group → After the write's atomic group: patches the in-memory path table from the committed rows and raises site.pathsMoved; never fails the run → Deliver the events this run queued, before the response; whatever is left over stays for the worker (adds `_events` to the result) */
        post: operations["restorePageFromTrash"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/pages/trash/{entry}/restore-translation": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission pages.write → Put the translation entry of params.entry into the body and set params.id to its document, so the steps behind it write it back like a save; the entry stays until content.dropTrash → Refuse to write back the entry of params.entry when importCheck names a conflict (a taken or reserved public path, a value that must be unique), or, for a deleted document, when it exists again; with the argument liveField and live, also a document, or a translation of a document, whose liveField holds live, and with always every document and translation, unless the request carries confirmed → Validate payload field pages.body against its JSON Schema → Sanitize HTML at format:"html" positions of payload field pages.body → Validate payload field pages.body against its JSON Schema → Validate payload field pages.accent against its JSON Schema → Referenced ids of pages must exist, and a referenced media file must have a type its field accepts → Before a content write of pages: refuse a change of the workflow state, keep the stored state on a restore or an import, start a migrated document in the file's state only where the job's creator may move it there and report every state not kept, put a document or translation back from the trash in its state only where the caller may move it there, and refuse to remove a live translation → Update a pages → Remove the pages entry of params.entry once it is written back, and put back the translation state the locale had when it was trashed; the entries of a restored document's other locales stay as translations to restore → Record the saved pages document from the result as a revision; its parent is the head, or the revision a restore put on the context → Index the references of a pages document → Index external links of pages → Queue event "page.updated" for the subscribed handler pipelines; the worker delivers it after this run → Recompute the public paths of the saved pages (result.id, else params.id) and of every document whose path depends on it; last step of the write's atomic group → After the write's atomic group: patches the in-memory path table from the committed rows and raises site.pathsMoved; never fails the run → Deliver the events this run queued, before the response; whatever is left over stays for the worker (adds `_events` to the result) */
        post: operations["restorePageTranslationFromTrash"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/pages/trash/empty": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission pages.delete → Select every pages trash entry into result.entries for content.purgeTrash → Drop the revisions of the pages documents and locales a select step of the content trash put in result.entries, each unless the document, in that locale, is stored again → Delete the pages entries a select step put in result.entries for good, and answer their ids in result.ids */
        post: operations["emptyPagesTrash"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/pages/trash/purge": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission pages.delete → Select the pages trash entries of body.ids, and those of the other locales of each deleted document among them, into result.entries for content.purgeTrash, reporting the unknown ids in result.skipped → Drop the revisions of the pages documents and locales a select step of the content trash put in result.entries, each unless the document, in that locale, is stored again → Delete the pages entries a select step put in result.entries for good, and answer their ids in result.ids */
        post: operations["purgePagesTrash"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/pages/tree": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission pages.manage → Every pages with its parent, label, valid paths and live state per locale */
        get: operations["pageTree"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/paths/rebuild": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission system.manage → Recompute every routed document's paths from content@1 outside any group (adds `rebuild` to the result) → Write the planned paths inside one atomic group; saves committed since the plan are recomputed there → After the write's atomic group: patches the in-memory path table from the committed rows and raises site.pathsMoved; never fails the run */
        post: operations["rebuildPaths"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/publish-all/blog": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission blog.manage → Mark every blog output for a re-render in the background, including documents that were never delivered (adds `marked` to the result) → Ask for a sitemap.xml, robots.txt and llms.txt export (and an llms-full.txt export with `llms.full` and a search index export with `search.enabled`) without running it here */
        post: operations["publishAllBlog"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/publish-all/pages": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission pages.manage → Mark every pages output for a re-render in the background, including documents that were never delivered (adds `marked` to the result) → Ask for a sitemap.xml, robots.txt and llms.txt export (and an llms-full.txt export with `llms.full` and a search index export with `search.enabled`) without running it here → Write redirects.json to the blobstore: editor rules first, then automatic ones (adds `redirects: { rules, skipped, skippedRules }` to the result) */
        post: operations["publishAllPages"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/publish-stale/pages/retry": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission pages.manage → Reset the attempts of every output whose re-render failed maxAttempts times and start it again (adds `retried` to the result) → Ask for a sitemap.xml, robots.txt and llms.txt export (and an llms-full.txt export with `llms.full` and a search index export with `search.enabled`) without running it here */
        post: operations["retryStalePages"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/publish-status/blog/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission blog.manage → Publish status per locale of a blog */
        get: operations["blogPublishStatus"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/publish-status/pages": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission pages.manage → How many outputs wait for a re-render, failed it, are rendering or have unknown dependencies, the oldest mark, the renders this process abandoned at the timeout, the last index, llms-full.txt and search index exports, and the outputs unpublished because their type or locale is no longer delivered */
        get: operations["pagesStaleStatus"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/publish-status/pages/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission pages.manage → Publish status per locale of a pages */
        get: operations["pagePublishStatus"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/redirects/auto": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission redirects.read → Effective automatic redirects (a moved document's old path, sorted by from) */
        get: operations["listAutoRedirects"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/redirects/auto/{path}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission redirects.write → Turn the automatic redirect at params.path into a removed tombstone; a replay of the move that created it cannot restore it → Write redirects.json to the blobstore: editor rules first, then automatic ones (adds `redirects: { rules, skipped, skippedRules }` to the result) → Queue event "redirects.autoRemoved" for the subscribed handler pipelines; the worker delivers it after this run → Deliver the events this run queued, before the response; whatever is left over stays for the worker (adds `_events` to the result) */
        delete: operations["removeAutoRedirect"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/redirects/match": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission redirects.read → Answer { matches, skippedRules }: per path in payload.paths the editor rule that redirects it, or null; tests the rules in the payload when it carries them, the stored rules otherwise, and applies the reserved paths, the skipped rows and the matching of redirects.lookup */
        post: operations["matchRedirects"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/references/broken": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission pages.manage → Broken references; with reportVerb only those of collections the caller may <fromType>.<reportVerb> */
        get: operations["brokenReferences"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/references/rebuild": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission pages.manage → Rebuild the reference index */
        post: operations["rebuildReferences"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/references/to/blog": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission blog.manage → Documents referencing each of up to 200 blog ids and what the guard of deleteBlog refuses over → Add what site.indexPath of deleteBlog refuses over, a child page or a mounted collection, to result.refusals of the blog referrers; a result without refusals stays without */
        get: operations["blogReferrersMany"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/references/to/blog/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission blog.manage → Documents referencing a blog and what the guard of deleteBlog refuses over → Add what site.indexPath of deleteBlog refuses over, a child page or a mounted collection, to result.refusals of the blog referrers; a result without refusals stays without → With ?locale=, start result.translation: what deleteBlogTranslation refuses the removal of that blog translation for → Add "live" to result.translation where the blog translation is live, so workflow.guard of deleteBlogTranslation refuses to remove it → Add to result.translation what site.indexPath of deleteBlogTranslation refuses once that blog translation is gone: published pages below without a path, a published default locale without a slug, a published locale without its required translated fields, a refused parent, or a path that cannot be used */
        get: operations["blogReferrers"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/references/to/media": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission pages.manage → Documents referencing each of up to 200 media ids and what the guard of deleteMedia refuses over */
        get: operations["mediaReferrersMany"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/references/to/media/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission pages.manage → Documents referencing a media and what the guard of deleteMedia refuses over */
        get: operations["mediaReferrers"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/references/to/pages": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission pages.manage → Documents referencing each of up to 200 pages ids and what the guard of deletePage refuses over → Add what site.indexPath of deletePage refuses over, a child page or a mounted collection, to result.refusals of the pages referrers; a result without refusals stays without */
        get: operations["pageReferrersMany"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/references/to/pages/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission pages.manage → Documents referencing a pages and what the guard of deletePage refuses over → Add what site.indexPath of deletePage refuses over, a child page or a mounted collection, to result.refusals of the pages referrers; a result without refusals stays without → With ?locale=, start result.translation: what deletePageTranslation refuses the removal of that pages translation for → Add "live" to result.translation where the pages translation is live, so workflow.guard of deletePageTranslation refuses to remove it → Add to result.translation what site.indexPath of deletePageTranslation refuses once that pages translation is gone: published pages below without a path, a published default locale without a slug, a published locale without its required translated fields, a refused parent, or a path that cannot be used */
        get: operations["pageReferrers"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/replication/points": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission system.manage → Restore points (snapshots and WAL segments) */
        get: operations["replicationPoints"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/replication/restore": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission system.manage → Require that the session's password was checked within the last 300 seconds, at login or through authn.confirmPassword; otherwise 403 REAUTH_REQUIRED → Rebuild the database at a point in time next to the live file; applied on the next start on the same disk, lost on an ephemeral disk */
        post: operations["replicationRestore"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/replication/snapshot": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission system.manage → Start a new generation with a full snapshot */
        post: operations["replicationSnapshot"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/replication/status": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission system.manage → Replication status; `note` carries the same hint as the module health, null when there is none; `notes` lists the same hints one by one, each with a stable code */
        get: operations["replicationStatus"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/rerender/blog/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission blog.manage → One blog document → Render and store published locales of a blog (adds `_delivery` to the result) → Ask for a sitemap.xml, robots.txt and llms.txt export (and an llms-full.txt export with `llms.full` and a search index export with `search.enabled`) without running it here */
        post: operations["rerenderBlog"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/rerender/pages/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission pages.manage → One pages document → Render and store published locales of a pages (adds `_delivery` to the result) → Ask for a sitemap.xml, robots.txt and llms.txt export (and an llms-full.txt export with `llms.full` and a search index export with `search.enabled`) without running it here */
        post: operations["rerenderPage"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/transfer/exports": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission transfer.export → Start an export for the caller: the collections named in content, media and users, in the locales named (all locales of the content model when none are). omitHiddenBlocks (default false) leaves the hidden blocks out of the blockFields of each chosen collection that names them and marks those collections in the manifest. transfer.advance reads it chunk by chunk through the export pipelines, as the caller, and packs it into an archive in parts → Queue event "transfer.started" for the subscribed handler pipelines; the worker delivers it after this run → Deliver the events this run queued, before the response; whatever is left over stays for the worker (adds `_events` to the result) */
        post: operations["startTransferExport"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/transfer/exports/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission transfer.export → A transfer job of kind export: its phase, sizes, the manifest of a staged file and its counts per area, or why it failed; a job of the other kind answers like an unknown id */
        get: operations["readTransferExport"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/transfer/exports/{id}/cancel": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission transfer.export → Cancel the job params.id of kind export, as transfer.cancel does; a job of the other kind answers like an unknown id and stays as it is → Queue event "transfer.cancelled" for the subscribed handler pipelines; the worker delivers it after this run → Deliver the events this run queued, before the response; whatever is left over stays for the worker (adds `_events` to the result) */
        post: operations["cancelTransferExport"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/transfer/exports/{id}/parts": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission transfer.export → Part `part` (from 0, default 0) of the caller's finished export params.id as binary; the header x-kestrel-parts and the job's parts, size and sha256 tell how many parts there are and what the whole file must match */
        get: operations["downloadTransferExport"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/transfer/exports/describe": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission transfer.export → What transfer.startExport would do with the same body, without starting it: per chosen collection whose export route names blockFields, those fields, the ones omitHiddenBlocks leaves the hidden blocks out of. An empty omittableBlockFields means transfer.startExport refuses omitHiddenBlocks for that choice; every validation refusal (400) of transfer.startExport answers here the same; the running-export limit (409) is not predicted */
        post: operations["describeTransferExport"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/transfer/exports/running": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission transfer.export → The transfer jobs of kind export that have not ended yet, as transfer.running lists them */
        get: operations["readRunningTransferExports"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/transfer/jobs/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission transfer.import → A transfer job of kind import: its phase, sizes, the manifest of a staged file and its counts per area, or why it failed; a job of the other kind answers like an unknown id */
        get: operations["readTransferJob"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/transfer/jobs/{id}/cancel": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission transfer.import → Cancel the job params.id of kind import, as transfer.cancel does; a job of the other kind answers like an unknown id and stays as it is → Queue event "transfer.cancelled" for the subscribed handler pipelines; the worker delivers it after this run → Deliver the events this run queued, before the response; whatever is left over stays for the worker (adds `_events` to the result) */
        post: operations["cancelTransferJob"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/transfer/jobs/{id}/check": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission transfer.import → Start the check pass of the caller's staged (or already checked) job params.id: mode migration keeps the file's ids, import gives new ones. Every entry runs its check pipeline once, as the caller, and writes nothing; transfer.advance raises the entries. omitHiddenBlocks (default false) drops the hidden blocks of the incoming documents from the blockFields each collection's export route names, as if the file were marked. For a collection the file marks as lacking hidden blocks, or whose hidden blocks omitHiddenBlocks drops, it counts the hidden blocks each stored document holds in those fields */
        post: operations["checkTransferJob"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/transfer/jobs/{id}/confirm": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission transfer.import → Require that the session's password was checked within the last 300 seconds, at login or through authn.confirmPassword; otherwise 403 REAUTH_REQUIRED → Start the import of the checked job params.id; only the user who created the job may. conflictMode skip (default) leaves changed and conflicting entries alone, overwrite writes over them, stop refuses to start while the check found any; includeBroken imports entries whose links or media ids point at nothing; removeHiddenBlocks, only with overwrite, lets it write over stored documents whose hidden blocks the file lacks, which it otherwise skips (reason hidden-blocks) → Queue event "transfer.confirmed" for the subscribed handler pipelines; the worker delivers it after this run → Deliver the events this run queued, before the response; whatever is left over stays for the worker (adds `_events` to the result) */
        post: operations["confirmTransferJob"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/transfer/jobs/{id}/report": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission transfer.import → One page of the report of job params.id of kind import, as transfer.report answers it; a job of the other kind answers like an unknown id */
        get: operations["readTransferReport"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/transfer/jobs/{id}/retry": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission transfer.import → Schedule the failed entries of the finished job params.id again; only the user who created the job may */
        post: operations["retryTransferJob"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/transfer/jobs/{id}/stage": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission transfer.import → Read the caller's complete upload params.id as a transfer file (ZIP archive or JSON) with every safety check of the format and stage one entry per document locale, media item, framing and user; a refused file fails the job and names the reason */
        post: operations["stageTransfer"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/transfer/jobs/running": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission transfer.import → The transfer jobs of kind import that have not ended yet, as transfer.running lists them */
        get: operations["readRunningTransferJobs"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/transfer/uploads": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission transfer.import → Open an upload of a transfer file for the caller: its total size in bytes and its SHA-256; the parts follow with transfer.uploadPart → Queue event "transfer.started" for the subscribed handler pipelines; the worker delivers it after this run → Deliver the events this run queued, before the response; whatever is left over stays for the worker (adds `_events` to the result) */
        post: operations["createTransferUpload"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/transfer/uploads/{id}/parts": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission transfer.import → Append part number `part` (from 0, in order, one file per part) to the caller's upload params.id; the part that completes the declared size checks the whole file against its SHA-256 */
        post: operations["uploadTransferPart"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/translations/of/blog": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission blog.manage → The translation state of each of up to 200 blog ids; an id that does not exist is left out */
        get: operations["listBlogTranslationStates"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/translations/of/blog/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission blog.manage → Where each locale of a blog stands against the default locale: translated, when its content last changed, the default-locale state it was saved on, and whether it is stale */
        get: operations["readBlogTranslationState"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/translations/of/blog/{id}/{locale}/current": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission blog.write → State that one translation of a blog (locale from the route or ?locale=) is up to date with the default locale; the content and the document's updatedAt stay as they are. Answers the new state. A stored updatedAt other than expectedUpdatedAt answers 409 */
        post: operations["markBlogTranslationCurrent"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/translations/of/pages": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission pages.manage → The translation state of each of up to 200 pages ids; an id that does not exist is left out */
        get: operations["listPagesTranslationStates"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/translations/of/pages/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission pages.manage → Where each locale of a pages stands against the default locale: translated, when its content last changed, the default-locale state it was saved on, and whether it is stale */
        get: operations["readPageTranslationState"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/translations/of/pages/{id}/{locale}/current": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission pages.write → State that one translation of a pages (locale from the route or ?locale=) is up to date with the default locale; the content and the document's updatedAt stay as they are. Answers the new state. A stored updatedAt other than expectedUpdatedAt answers 409 */
        post: operations["markPageTranslationCurrent"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/users/{id}/audit/anonymize": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission users.manage → Require that the session's password was checked within the last 300 seconds, at login or through authn.confirmPassword; otherwise 403 REAUTH_REQUIRED → Require that params.id is the id of no user, active or not; the guard of the routes that clean up after a deleted user. An id that is not a UUID, the form of every user id, is refused → Strip the user in `params.id` or the event payload's `id` from every audit entry: their identity id, every param holding it and their id in `params.ids` go, and in a run started by an event also the login name in `payload.result.username` from sign-in entries; the event, its time and the other params stay → Queue event "user.auditAnonymizeRetried" for the subscribed handler pipelines; the worker delivers it after this run → Deliver the events this run queued, before the response; whatever is left over stays for the worker (adds `_events` to the result) */
        post: operations["retryAnonymizeAuditUser"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/users/{id}/revisions/reassign": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission users.manage → Require that params.id is the id of no user, active or not; the guard of the routes that clean up after a deleted user. An id that is not a UUID, the form of every user id, is refused → Verify the user reference at payload.reassignTo: it must be a user id, { id }, or null. Writes its canonical { id, name } to verifiedUser, or null when there was none to verify. authn.verifyUser:reassignTo reads payload.reassignTo; authn.verifyUser:result.reassignTo reads payload.result.reassignTo, the shape an event hands over → Replace the author of every revision written by the user in `params.id` or the event payload's `id`, with the canonical `{ id, name }` a preceding step's `verifiedUser` (e.g. `authn.verifyUser`) verified. Without a target, the anonymous author `{ id: null, name: null }` → Queue event "user.revisionsReassignRetried" for the subscribed handler pipelines; the worker delivers it after this run → Deliver the events this run queued, before the response; whatever is left over stays for the worker (adds `_events` to the result) */
        post: operations["retryReassignRevisionAuthor"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/admin/users/{id}/workflow/reassign": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission users.manage → Require that params.id is the id of no user, active or not; the guard of the routes that clean up after a deleted user. An id that is not a UUID, the form of every user id, is refused → Verify the user reference at payload.reassignTo: it must be a user id, { id }, or null. Writes its canonical { id, name } to verifiedUser, or null when there was none to verify. authn.verifyUser:reassignTo reads payload.reassignTo; authn.verifyUser:result.reassignTo reads payload.result.reassignTo, the shape an event hands over → Replace the account in `params.id` or the event payload's `id` in workflow history and schedules with the `verifiedUser` a preceding step verified, or with the anonymous actor */
        post: operations["retryReassignWorkflowActor"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/blog": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Identify the caller if a valid token is present; a state-changing request authenticated by the session cookie must come from the same origin → Requires permission blog.read → List blog → Leave every hidden block (hidden: true) and its subtree out of body of the blog result, one document or each item of a list; everything else passes through → Add _paths (locale → path) to the blog result, reachable paths only → Keep only the blog fields the caller may see: anonymousFields.blog without an identity or a configured role; otherwise everything when one of its roles has no field grant for blog, else the union of its roles' grants and the anonymous one; a caller kept to a grant may sort only by a field it names whole or by id, createdAt and updatedAt, and may search only the fields it names whole when the listing before this step reports the fields it searched */
        get: operations["listBlog"];
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission blog.write → Validate payload field blog.body against its JSON Schema → Sanitize HTML at format:"html" positions of payload field blog.body → Validate payload field blog.body against its JSON Schema → Validate payload field blog.days against its JSON Schema → Validate payload field blog.doors against its JSON Schema → Validate payload field blog.hours against its JSON Schema → Validate payload field blog.period against its JSON Schema → Validate payload field blog.zone against its JSON Schema → Referenced ids of blog must exist, and a referenced media file must have a type its field accepts → Before a content write of blog: refuse a change of the workflow state, keep the stored state on a restore or an import, start a migrated document in the file's state only where the job's creator may move it there and report every state not kept, put a document or translation back from the trash in its state only where the caller may move it there, and refuse to remove a live translation → Create a blog → Record the saved blog document from the result as a revision; its parent is the head, or the revision a restore put on the context → Index the references of a blog document → Index external links of blog → Queue event "blog.created" for the subscribed handler pipelines; the worker delivers it after this run → Recompute the public paths of the saved blog (result.id, else params.id) and of every document whose path depends on it; last step of the write's atomic group → After the write's atomic group: patches the in-memory path table from the committed rows and raises site.pathsMoved; never fails the run → Deliver the events this run queued, before the response; whatever is left over stays for the worker (adds `_events` to the result) */
        post: operations["createBlog"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/blog/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Identify the caller if a valid token is present; a state-changing request authenticated by the session cookie must come from the same origin → Requires permission blog.read → One blog document → Leave every hidden block (hidden: true) and its subtree out of body of the blog result, one document or each item of a list; everything else passes through → Add _paths (locale → path) to the blog result, reachable paths only → Keep only the blog fields the caller may see: anonymousFields.blog without an identity or a configured role; otherwise everything when one of its roles has no field grant for blog, else the union of its roles' grants and the anonymous one */
        get: operations["readBlog"];
        put?: never;
        post?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission blog.delete → Refuse deletion while blog is referenced → Keep the stored blog document of params.id, every locale of it, in the trash; the document stays until a step removes it → Delete a blog → After a blog document or translation was removed: drop its history and schedules → Drop indexed references of a blog document → Drop indexed links of blog → Queue event "blog.deleted" for the subscribed handler pipelines; the worker delivers it after this run → Recompute the public paths of the saved blog (result.id, else params.id) and of every document whose path depends on it; last step of the write's atomic group → After the write's atomic group: patches the in-memory path table from the committed rows and raises site.pathsMoved; never fails the run → Deliver the events this run queued, before the response; whatever is left over stays for the worker (adds `_events` to the result) */
        delete: operations["deleteBlog"];
        options?: never;
        head?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission blog.write → Validate payload field blog.body against its JSON Schema → Sanitize HTML at format:"html" positions of payload field blog.body → Validate payload field blog.body against its JSON Schema → Validate payload field blog.days against its JSON Schema → Validate payload field blog.doors against its JSON Schema → Validate payload field blog.hours against its JSON Schema → Validate payload field blog.period against its JSON Schema → Validate payload field blog.zone against its JSON Schema → Referenced ids of blog must exist, and a referenced media file must have a type its field accepts → Before a content write of blog: refuse a change of the workflow state, keep the stored state on a restore or an import, start a migrated document in the file's state only where the job's creator may move it there and report every state not kept, put a document or translation back from the trash in its state only where the caller may move it there, and refuse to remove a live translation → Update a blog → Record the saved blog document from the result as a revision; its parent is the head, or the revision a restore put on the context → Index the references of a blog document → Index external links of blog → Queue event "blog.updated" for the subscribed handler pipelines; the worker delivers it after this run → Recompute the public paths of the saved blog (result.id, else params.id) and of every document whose path depends on it; last step of the write's atomic group → After the write's atomic group: patches the in-memory path table from the committed rows and raises site.pathsMoved; never fails the run → Deliver the events this run queued, before the response; whatever is left over stays for the worker (adds `_events` to the result) */
        patch: operations["updateBlog"];
        trace?: never;
    };
    "/blog/{id}/presence": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission blog.write → Mark the caller as present on the blog record params.id (the blog itself without one) for 90 s and list the names of the others present there */
        post: operations["touchBlogPresence"];
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission blog.write → Remove the caller's presence on the blog record params.id (the blog itself without one) at once */
        delete: operations["leaveBlogPresence"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/blog/{id}/translations/{locale}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission blog.delete → Before a content write of blog: refuse a change of the workflow state, keep the stored state on a restore or an import, start a migrated document in the file's state only where the job's creator may move it there and report every state not kept, put a document or translation back from the trash in its state only where the caller may move it there, and refuse to remove a live translation → Keep one locale of the stored blog document of params.id in the trash; a locale that holds nothing keeps nothing → Remove one translation of a blog (locale from the route or ?locale=); the document stays in its other locales → After a blog document or translation was removed: drop its history and schedules → Index the references of a blog document → Index external links of blog → Queue event "blog.translationRemoved" for the subscribed handler pipelines; the worker delivers it after this run → Recompute the public paths of the saved blog (result.id, else params.id) and of every document whose path depends on it; last step of the write's atomic group → After the write's atomic group: patches the in-memory path table from the committed rows and raises site.pathsMoved; never fails the run → Deliver the events this run queued, before the response; whatever is left over stays for the worker (adds `_events` to the result) */
        delete: operations["deleteBlogTranslation"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/llms-full.txt": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Answer llms-full.txt as the last export stored it under the prefix, with the content type the export writes it with, its sha256 as ETag and `cache-control: no-cache`; no permission check (the file is public) and it never starts an export → Keep only the indexFile fields the caller may see: anonymousFields.indexFile without an identity or a configured role; otherwise everything when one of its roles has no field grant for indexFile, else the union of its roles' grants and the anonymous one */
        get: operations["serveLlmsFullTxt"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/llms.txt": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Answer llms.txt as the last export stored it under the prefix, with the content type the export writes it with, its sha256 as ETag and `cache-control: no-cache`; no permission check (the file is public) and it never starts an export → Keep only the indexFile fields the caller may see: anonymousFields.indexFile without an identity or a configured role; otherwise everything when one of its roles has no field grant for indexFile, else the union of its roles' grants and the anonymous one */
        get: operations["serveLlmsTxt"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/login": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Rate limit bucket login, counted by client address → Rate limit bucket loginAccount, counted by username; a device with a valid device cookie for the account is counted in its own budget instead → Log in with credentials; the token comes back in the body and in an HttpOnly session cookie → After authn.login: check the second factor with payload.code (a time-based or a recovery code). A refusal ends the session the login opened; a code that confirms a new factor adds result.recoveryCodes, shown once. From a known device, wrong codes neither count towards nor wait for the factor's lock; they count towards a lock of the known devices' path, knownDeviceMaxFailures in a row for knownDeviceLockSeconds. A device counts as known only once its knownDevice.id passed a check of this factor; a reset forgets these devices → After a successful sign-in: hand the device a signed device cookie bound to the account name as entered, when the body field bucket loginAccount reads names the signed-in account (compared like the bucket's key, ignoring case, width and surrounding spaces), so the device's next sign-ins to that account count against its own budget → Queue event "auth.loggedIn" for the subscribed handler pipelines; the worker delivers it after this run → Deliver the events this run queued, before the response; whatever is left over stays for the worker (adds `_events` to the result) */
        post: operations["login"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/login/second-factor": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Rate limit bucket login, counted by client address → Rate limit bucket loginAccount, counted by username; a device with a valid device cookie for the account is counted in its own budget instead → Check the password through authn@1 and start setting up a second factor: answers the new secret and its otpauth URI to the caller it identified; the next login with a code for it confirms it */
        post: operations["setupSecondFactor"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/logout": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Remove every presence of the caller, e.g. before signing out; does nothing without a signed-in caller → End the current session and remove the session cookie → Queue event "auth.loggedOut" for the subscribed handler pipelines; the worker delivers it after this run → Deliver the events this run queued, before the response; whatever is left over stays for the worker (adds `_events` to the result) */
        post: operations["logout"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/me": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Current identity */
        get: operations["me"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/me/confirm-password": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Rate limit bucket passwordCheck, counted by identity → Confirm the caller's password; marks the session as freshly authenticated for authn.requireRecentAuth */
        post: operations["confirmPassword"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/me/password": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Rate limit bucket passwordCheck, counted by identity → Change own password → Queue event "user.passwordChanged" for the subscribed handler pipelines; the worker delivers it after this run → Deliver the events this run queued, before the response; whatever is left over stays for the worker (adds `_events` to the result) */
        post: operations["changePassword"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/me/sessions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → The caller's own live sessions, newest first: when each began, when it last made a request (null without idleTimeoutSeconds) and which one is the caller's; the id is an opaque handle for authn.endSession, never a token */
        get: operations["listOwnSessions"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/me/sessions/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → End one of the caller's own sessions, named by params.id; another user's session answers 404 like an unknown one. Ending the caller's current session also removes the session cookie */
        delete: operations["endOwnSession"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/me/sessions/end-others": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → End every session of the caller but the current one, and answer how many it ended */
        post: operations["endOtherSessions"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/media": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Identify the caller if a valid token is present; a state-changing request authenticated by the session cookie must come from the same origin → Requires permission media.read → List media, newest first; anonymous callers may only fetch by ids; with texts, q also matches the alt text, title and description → Add available, variants[], variantCounts, focus and framing to a media item or list (result.id or result.items); a variant whose path has no object yet is never listed, a hidden item lists no variants and is not available, and framing.ratios has one entry per ratio of the cover sizes → Keep only the media fields the caller may see: anonymousFields.media without an identity or a configured role; otherwise everything when one of its roles has no field grant for media, else the union of its roles' grants and the anonymous one; a caller kept to a grant may sort only by a field it names whole or by id, createdAt and updatedAt, and may search only the fields it names whole when the listing before this step reports the fields it searched */
        get: operations["listMedia"];
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission media.write → Sanitize uploaded SVG files, also SVG content declared as another image type (scripts, handlers, external references removed) → Upload one or more files (multipart field `file`, repeatable). A single file returns the item; multiple files return per-file results. Idempotent: same folder, same filename and same bytes return the item that is already there, and the step then ends the pipeline itself (200), so no following step – notably events.emit:media.uploaded – runs for an upload that stored nothing → Queue event "media.uploaded" for the subscribed handler pipelines; the worker delivers it after this run → Deliver the events this run queued, before the response; whatever is left over stays for the worker (adds `_events` to the result) */
        post: operations["uploadMedia"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/media/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Identify the caller if a valid token is present; a state-changing request authenticated by the session cookie must come from the same origin → Requires permission media.read → Media metadata → Add available, variants[], variantCounts, focus and framing to a media item or list (result.id or result.items); a variant whose path has no object yet is never listed, a hidden item lists no variants and is not available, and framing.ratios has one entry per ratio of the cover sizes → Keep only the media fields the caller may see: anonymousFields.media without an identity or a configured role; otherwise everything when one of its roles has no field grant for media, else the union of its roles' grants and the anonymous one */
        get: operations["getMedia"];
        put?: never;
        post?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission media.delete → Refuse deletion while media is referenced → Delete file and metadata: end the item's readiness, then remove copy, blob and row, then a final sweep → Delete one media item's variants and retired paths (blob + rows) → Queue event "media.deleted" for the subscribed handler pipelines; the worker delivers it after this run → Deliver the events this run queued, before the response; whatever is left over stays for the worker (adds `_events` to the result) */
        delete: operations["deleteMedia"];
        options?: never;
        head?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission media.write → Rename, move, set provenance or texts (alt/title/description per locale) with their origin; a text changed without an origin loses the stored one; the file's key and path never change → Queue event "media.updated" for the subscribed handler pipelines; the worker delivers it after this run → Deliver the events this run queued, before the response; whatever is left over stays for the worker (adds `_events` to the result) */
        patch: operations["updateMedia"];
        trace?: never;
    };
    "/media/{id}/{name}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Identify the caller if a valid token is present; a state-changing request authenticated by the session cookie must come from the same origin → Requires permission media.read → The file at its public URL (params.id, params.name); the name must be the one it was uploaded under → Keep only the mediaFile fields the caller may see: anonymousFields.mediaFile without an identity or a configured role; otherwise everything when one of its roles has no field grant for mediaFile, else the union of its roles' grants and the anonymous one */
        get: operations["serveMediaFile"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/media/{id}/file": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Identify the caller if a valid token is present; a state-changing request authenticated by the session cookie must come from the same origin → Requires permission media.read → The file itself → Keep only the mediaFile fields the caller may see: anonymousFields.mediaFile without an identity or a configured role; otherwise everything when one of its roles has no field grant for mediaFile, else the union of its roles' grants and the anonymous one */
        get: operations["downloadMedia"];
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission media.write → Sanitize uploaded SVG files, also SVG content declared as another image type (scripts, handlers, external references removed) → Replace the bytes of the item params.id with the one uploaded file (multipart field `file`): the id, public URL, name, folder and texts stay, size, checksum, dimensions and updatedAt follow the new file, the public copy is written again and the earlier bytes are gone for good. The new file must be published as the same type as the stored one. The same bytes again change nothing, and the step then ends the pipeline itself (200), so no following step – notably events.emit:media.replaced – runs. Refused with 409 unless replaceOriginals is set; with it media.serve answers originals with no-cache and an ETag. The variants of an image are not touched: a following events.emit:media.replaced reaches images.refresh → Queue event "media.replaced" for the subscribed handler pipelines; the worker delivers it after this run → Deliver the events this run queued, before the response; whatever is left over stays for the worker (adds `_events` to the result) */
        put: operations["replaceMedia"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/media/{id}/framing": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission media.write → Replace the framing of one media item (params.id): a focus rectangle and manual crops keyed by reduced ratio, normalised to 0..1 on the oriented original; an empty one removes it. Re-plans the item, so each cover size whose crop changes renders again at its path while the old variant keeps being served; raises images.variantsChanged when the focus changes → Generate variants for one media item (id from params.id or payload.id), or for each id in payload.ids (unknown ids are skipped) → Media metadata → Add available, variants[], variantCounts, focus and framing to a media item or list (result.id or result.items); a variant whose path has no object yet is never listed, a hidden item lists no variants and is not available, and framing.ratios has one entry per ratio of the cover sizes → Keep only the media fields the caller may see: anonymousFields.media without an identity or a configured role; otherwise everything when one of its roles has no field grant for media, else the union of its roles' grants and the anonymous one */
        put: operations["setMediaFraming"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/media/{id}/variants/{file}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Identify the caller if a valid token is present; a state-changing request authenticated by the session cookie must come from the same origin → Requires permission media.read → The variant at its public URL (params.id, params.file), or the original's bytes when no render is at that path yet; x-kestrel-variant: original marks the fallback → Keep only the mediaFile fields the caller may see: anonymousFields.mediaFile without an identity or a configured role; otherwise everything when one of its roles has no field grant for mediaFile, else the union of its roles' grants and the anonymous one */
        get: operations["serveImageVariant"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/media/folders": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission media.list → Folders (persistent and implied) with item counts; anonymous callers are refused */
        get: operations["listMediaFolders"];
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission media.write → Create a folder (idempotent: an existing folder is returned unchanged) */
        post: operations["createMediaFolder"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/media/folders/{path}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission media.delete → Item ids in a folder, for use with references.guardAll:media before removeFolder → Refuse while any of result.ids of media is referenced → Delete a folder and everything in it (each item as media.remove) → Delete variants for every id in result.ids (from media.listFolderItems, media.removeFolder or media.purge) → Queue event "media.deleted" for the subscribed handler pipelines; the worker delivers it after this run → Deliver the events this run queued, before the response; whatever is left over stays for the worker (adds `_events` to the result) */
        delete: operations["deleteMediaFolder"];
        options?: never;
        head?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission media.write → Rename or move a folder (metadata only: keys and paths do not change) */
        patch: operations["renameMediaFolder"];
        trace?: never;
    };
    "/media/trash": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission media.write → The trashed items, most recently trashed first, with trashedAt and expiresAt and no public path; with texts, q also matches the alt text, title and description */
        get: operations["listMediaTrash"];
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission media.delete → Move the items in body.ids to the trash: the library no longer shows them, their names are free and their public copies are removed, while media@1 still reads them as ready until media.purge; per-id answer: result.ids holds every id that is trashed afterwards, an already trashed one also in result.unchanged (its public copy is removed again), an unknown one is skipped; a store failure for one id does not stop the others: an id that is trashed but whose public copy stayed is in result.copyFailed, and a repeated request removes the copy, an id that could not be moved stays as it was and is in result.failed, and only when no id was trashed and one failed does the step answer with the error → Hide the variants of every id in result.ids (from media.trash or media.trashFolder): their public copies are removed and their paths are neither served, exported nor copied again until images.showMany, while rows and stored variants stay; raises no images.variantsChanged; with result.trashVersions (from the same steps), an id whose variants a later move already showed is left alone → Queue event "media.trashed" for the subscribed handler pipelines; the worker delivers it after this run → Deliver the events this run queued, before the response; whatever is left over stays for the worker (adds `_events` to the result) */
        post: operations["trashMedia"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/media/trash/empty": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission media.delete → Select every trashed item into result.ids for media.purge → Keep only the media ids in result.ids that nothing references and add each referenced one to result.skipped as { id, reason: "referenced" }, so a following delete leaves it alone → Delete trashed items for good, each as media.remove: the ids in result.ids when an earlier step selected them (its result.skipped is kept), otherwise body.ids (at most 200); an item whose purge stopped halfway is finished, any other id that is not trashed is skipped → Delete variants for every id in result.ids (from media.listFolderItems, media.removeFolder or media.purge) → Queue event "media.deleted" for the subscribed handler pipelines; the worker delivers it after this run → Deliver the events this run queued, before the response; whatever is left over stays for the worker (adds `_events` to the result) */
        post: operations["emptyMediaTrash"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/media/trash/folders/{path}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission media.delete → Move every ready item in a folder's subtree to the trash, delete its failed and abandoned uploads, and drop the folder rows of that subtree; an upload still under way keeps its folder listed; media.restore recreates the folders of the items it restores; result.ids also holds the items of the subtree already in the trash, named in result.unchanged, so a repeated request reaches them again after the folder is gone; an item that could not be moved stays in the library, keeps the folder listed and is in result.failed, an item whose public copy stayed is in result.copyFailed, as for media.trash → Hide the variants of every id in result.ids (from media.trash or media.trashFolder): their public copies are removed and their paths are neither served, exported nor copied again until images.showMany, while rows and stored variants stay; raises no images.variantsChanged; with result.trashVersions (from the same steps), an id whose variants a later move already showed is left alone → Queue event "media.trashed" for the subscribed handler pipelines; the worker delivers it after this run → Deliver the events this run queued, before the response; whatever is left over stays for the worker (adds `_events` to the result) */
        post: operations["trashMediaFolder"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/media/trash/purge": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission media.delete → Select the trashed items among body.ids, and those whose purge stopped halfway, into result.ids for media.purge, reporting the others in result.skipped → Keep only the media ids in result.ids that nothing references and add each referenced one to result.skipped as { id, reason: "referenced" }, so a following delete leaves it alone → Delete trashed items for good, each as media.remove: the ids in result.ids when an earlier step selected them (its result.skipped is kept), otherwise body.ids (at most 200); an item whose purge stopped halfway is finished, any other id that is not trashed is skipped → Delete variants for every id in result.ids (from media.listFolderItems, media.removeFolder or media.purge) → Queue event "media.deleted" for the subscribed handler pipelines; the worker delivers it after this run → Deliver the events this run queued, before the response; whatever is left over stays for the worker (adds `_events` to the result) */
        post: operations["purgeMedia"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/media/trash/restore": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission media.write → Bring the trashed items in body.ids back with the same id, key, path, folder and texts; a display name taken meanwhile becomes <stem>-<n>.<ext> (listed in renamed); per-id answer: result.ids holds every id that is ready afterwards, an already ready one also in result.unchanged (its public copy is ensured), an unknown one is skipped; a store failure for one id does not stop the others: an id that is back but whose public copy was not written is in result.copyFailed, and a repeated request writes the copy, an id that could not be brought back stays in the trash and is in result.failed, and only when no id came back and one failed does the step answer with the error → Show the variants of every id in result.ids again (from media.restore) and write their public copies; raises no images.variantsChanged; with result.trashVersions, an id whose variants a later move already hid stays hidden → Queue event "media.restored" for the subscribed handler pipelines; the worker delivers it after this run → Deliver the events this run queued, before the response; whatever is left over stays for the worker (adds `_events` to the result) */
        post: operations["restoreMedia"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/pages": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Identify the caller if a valid token is present; a state-changing request authenticated by the session cookie must come from the same origin → Requires permission pages.read → List pages → Leave every hidden block (hidden: true) and its subtree out of body of the pages result, one document or each item of a list; everything else passes through → Add _paths (locale → path) to the pages result, reachable paths only → Keep only the pages fields the caller may see: anonymousFields.pages without an identity or a configured role; otherwise everything when one of its roles has no field grant for pages, else the union of its roles' grants and the anonymous one; a caller kept to a grant may sort only by a field it names whole or by id, createdAt and updatedAt, and may search only the fields it names whole when the listing before this step reports the fields it searched */
        get: operations["listPages"];
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission pages.write → Validate payload field pages.body against its JSON Schema → Sanitize HTML at format:"html" positions of payload field pages.body → Validate payload field pages.body against its JSON Schema → Validate payload field pages.accent against its JSON Schema → Referenced ids of pages must exist, and a referenced media file must have a type its field accepts → Before a content write of pages: refuse a change of the workflow state, keep the stored state on a restore or an import, start a migrated document in the file's state only where the job's creator may move it there and report every state not kept, put a document or translation back from the trash in its state only where the caller may move it there, and refuse to remove a live translation → Create a pages → Record the saved pages document from the result as a revision; its parent is the head, or the revision a restore put on the context → Index the references of a pages document → Index external links of pages → Queue event "page.created" for the subscribed handler pipelines; the worker delivers it after this run → Recompute the public paths of the saved pages (result.id, else params.id) and of every document whose path depends on it; last step of the write's atomic group → After the write's atomic group: patches the in-memory path table from the committed rows and raises site.pathsMoved; never fails the run → Deliver the events this run queued, before the response; whatever is left over stays for the worker (adds `_events` to the result) */
        post: operations["createPage"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/pages/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Identify the caller if a valid token is present; a state-changing request authenticated by the session cookie must come from the same origin → Requires permission pages.read → One pages document → Leave every hidden block (hidden: true) and its subtree out of body of the pages result, one document or each item of a list; everything else passes through → Add _paths (locale → path) to the pages result, reachable paths only → Keep only the pages fields the caller may see: anonymousFields.pages without an identity or a configured role; otherwise everything when one of its roles has no field grant for pages, else the union of its roles' grants and the anonymous one */
        get: operations["readPage"];
        put?: never;
        post?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission pages.delete → Refuse deletion while pages is referenced → Keep the stored pages document of params.id, every locale of it, in the trash; the document stays until a step removes it → Delete a pages → After a pages document or translation was removed: drop its history and schedules → Drop indexed references of a pages document → Drop indexed links of pages → Queue event "page.deleted" for the subscribed handler pipelines; the worker delivers it after this run → Recompute the public paths of the saved pages (result.id, else params.id) and of every document whose path depends on it; last step of the write's atomic group → After the write's atomic group: patches the in-memory path table from the committed rows and raises site.pathsMoved; never fails the run → Deliver the events this run queued, before the response; whatever is left over stays for the worker (adds `_events` to the result) */
        delete: operations["deletePage"];
        options?: never;
        head?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission pages.write → Validate payload field pages.body against its JSON Schema → Sanitize HTML at format:"html" positions of payload field pages.body → Validate payload field pages.body against its JSON Schema → Validate payload field pages.accent against its JSON Schema → Referenced ids of pages must exist, and a referenced media file must have a type its field accepts → Before a content write of pages: refuse a change of the workflow state, keep the stored state on a restore or an import, start a migrated document in the file's state only where the job's creator may move it there and report every state not kept, put a document or translation back from the trash in its state only where the caller may move it there, and refuse to remove a live translation → Update a pages → Record the saved pages document from the result as a revision; its parent is the head, or the revision a restore put on the context → Index the references of a pages document → Index external links of pages → Queue event "page.updated" for the subscribed handler pipelines; the worker delivers it after this run → Recompute the public paths of the saved pages (result.id, else params.id) and of every document whose path depends on it; last step of the write's atomic group → After the write's atomic group: patches the in-memory path table from the committed rows and raises site.pathsMoved; never fails the run → Deliver the events this run queued, before the response; whatever is left over stays for the worker (adds `_events` to the result) */
        patch: operations["updatePage"];
        trace?: never;
    };
    "/pages/{id}/presence": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission pages.write → Mark the caller as present on the pages record params.id (the pages itself without one) for 90 s and list the names of the others present there */
        post: operations["touchPagePresence"];
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission pages.write → Remove the caller's presence on the pages record params.id (the pages itself without one) at once */
        delete: operations["leavePagePresence"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/pages/{id}/translations/{locale}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission pages.delete → Before a content write of pages: refuse a change of the workflow state, keep the stored state on a restore or an import, start a migrated document in the file's state only where the job's creator may move it there and report every state not kept, put a document or translation back from the trash in its state only where the caller may move it there, and refuse to remove a live translation → Keep one locale of the stored pages document of params.id in the trash; a locale that holds nothing keeps nothing → Remove one translation of a pages (locale from the route or ?locale=); the document stays in its other locales → After a pages document or translation was removed: drop its history and schedules → Index the references of a pages document → Index external links of pages → Queue event "page.translationRemoved" for the subscribed handler pipelines; the worker delivers it after this run → Recompute the public paths of the saved pages (result.id, else params.id) and of every document whose path depends on it; last step of the write's atomic group → After the write's atomic group: patches the in-memory path table from the committed rows and raises site.pathsMoved; never fails the run → Deliver the events this run queued, before the response; whatever is left over stays for the worker (adds `_events` to the result) */
        delete: operations["deletePageTranslation"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/redirects": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Identify the caller if a valid token is present; a state-changing request authenticated by the session cookie must come from the same origin → Requires permission redirects.read → One redirects document → Keep only the redirects fields the caller may see: anonymousFields.redirects without an identity or a configured role; otherwise everything when one of its roles has no field grant for redirects, else the union of its roles' grants and the anonymous one */
        get: operations["getRedirects"];
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission redirects.write → Validate payload field redirects.rules against its JSON Schema → Compile the redirect rules of the payload; VALIDATION names the offending row, also for a rule that redirects into an active automatic redirect and for rules that redirect in a loop → Replace the redirects document → Index the references of a redirects document → Write redirects.json to the blobstore: editor rules first, then automatic ones (adds `redirects: { rules, skipped, skippedRules }` to the result) → Queue event "redirects.updated" for the subscribed handler pipelines; the worker delivers it after this run → Deliver the events this run queued, before the response; whatever is left over stays for the worker (adds `_events` to the result) */
        put: operations["setRedirects"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/redirects.json": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The compiled redirect list (same content as redirects.json) → Keep only the redirectRules fields the caller may see: anonymousFields.redirectRules without an identity or a configured role; otherwise everything when one of its roles has no field grant for redirectRules, else the union of its roles' grants and the anonymous one */
        get: operations["renderRedirects"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/redirects/presence": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission redirects.write → Mark the caller as present on the redirects record params.id (the redirects itself without one) for 90 s and list the names of the others present there */
        post: operations["touchRedirectsPresence"];
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission redirects.write → Remove the caller's presence on the redirects record params.id (the redirects itself without one) at once */
        delete: operations["leaveRedirectsPresence"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/robots.txt": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Answer robots.txt as the last export stored it under the prefix, with the content type the export writes it with, its sha256 as ETag and `cache-control: no-cache`; no permission check (the file is public) and it never starts an export → Keep only the indexFile fields the caller may see: anonymousFields.indexFile without an identity or a configured role; otherwise everything when one of its roles has no field grant for indexFile, else the union of its roles' grants and the anonymous one */
        get: operations["serveRobotsTxt"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/routes/blog/{path}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Identify the caller if a valid token is present; a state-changing request authenticated by the session cookie must come from the same origin → Requires permission blog.read → Resolve a site path to a blog document (default locale unprefixed) → Leave every hidden block (hidden: true) and its subtree out of body of the blog result, one document or each item of a list; everything else passes through → Replace internal kestrel:<type>:<id> references in the blog document with public paths (_links map added) → Keep only the blog fields the caller may see: anonymousFields.blog without an identity or a configured role; otherwise everything when one of its roles has no field grant for blog, else the union of its roles' grants and the anonymous one */
        get: operations["resolveBlog"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/settings": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Identify the caller if a valid token is present; a state-changing request authenticated by the session cookie must come from the same origin → Requires permission settings.read → One settings document → Replace internal kestrel:<type>:<id> references in the settings document with public paths (_links map added) → Keep only the settings fields the caller may see: anonymousFields.settings without an identity or a configured role; otherwise everything when one of its roles has no field grant for settings, else the union of its roles' grants and the anonymous one */
        get: operations["getSettings"];
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission settings.write → Validate payload field settings.navigation against its JSON Schema → Validate payload field settings.mounts against its JSON Schema → Replace the settings document → Queue event "settings.updated" for the subscribed handler pipelines; the worker delivers it after this run → Validate the stored mount assignment and move every document of each collection whose mount page changed; last step of the settings write's atomic group → After the write's atomic group: patches the in-memory path table from the committed rows and raises site.pathsMoved; never fails the run → Deliver the events this run queued, before the response; whatever is left over stays for the worker (adds `_events` to the result) → Index the references of a settings document */
        put: operations["setSettings"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/settings/presence": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission settings.write → Mark the caller as present on the settings record params.id (the settings itself without one) for 90 s and list the names of the others present there */
        post: operations["touchSettingsPresence"];
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission settings.write → Remove the caller's presence on the settings record params.id (the settings itself without one) at once */
        delete: operations["leaveSettingsPresence"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/site/{path}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Identify the caller if a valid token is present; a state-changing request authenticated by the session cookie must come from the same origin → Requires permission pages.read → End the pipeline with { redirect: { to, status } } on an editor rule or an automatic redirect (a moved document's old path); pass through otherwise → End the run with { route: { type } } when params.path is reachable and belongs to a routed collection other than pages; pass through otherwise → Resolve a site path to a pages document (default locale unprefixed) → Leave every hidden block (hidden: true) and its subtree out of body of the pages result, one document or each item of a list; everything else passes through → Replace internal kestrel:<type>:<id> references in the pages document with public paths (_links map added) → Keep only the pages fields the caller may see: anonymousFields.pages without an identity or a configured role; otherwise everything when one of its roles has no field grant for pages, else the union of its roles' grants and the anonymous one */
        get: operations["resolvePage"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/sitemap.xml": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Answer sitemap.xml as the last export stored it under the prefix, with the content type the export writes it with, its sha256 as ETag and `cache-control: no-cache`; no permission check (the file is public) and it never starts an export → Keep only the indexFile fields the caller may see: anonymousFields.indexFile without an identity or a configured role; otherwise everything when one of its roles has no field grant for indexFile, else the union of its roles' grants and the anonymous one */
        get: operations["serveSitemapXml"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/users": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission users.manage → List users */
        get: operations["listUsers"];
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission users.manage → Require that the session's password was checked within the last 300 seconds, at login or through authn.confirmPassword; otherwise 403 REAUTH_REQUIRED → Validate the role names at payload.roles against the configured roles; an absent value passes. authz.validateRoles:roles reads payload.roles, the shape authn.createUser and authn.updateUser accept → Create a user → Queue event "user.created" for the subscribed handler pipelines; the worker delivers it after this run → Deliver the events this run queued, before the response; whatever is left over stays for the worker (adds `_events` to the result) */
        post: operations["createUser"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/users/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission users.manage → One user */
        get: operations["getUser"];
        put?: never;
        post?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission users.manage → Require that the session's password was checked within the last 300 seconds, at login or through authn.confirmPassword; otherwise 403 REAUTH_REQUIRED → Delete a user and their sessions for good; `reassignTo` names the active user their authored history moves to, without it the history is anonymised → Queue event "user.deleted?with=result" for the subscribed handler pipelines; the worker delivers it after this run → Deliver the events this run queued, before the response; whatever is left over stays for the worker (adds `_events` to the result) */
        delete: operations["deleteUser"];
        options?: never;
        head?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission users.manage → Require that the session's password was checked within the last 300 seconds, at login or through authn.confirmPassword; otherwise 403 REAUTH_REQUIRED → Validate the role names at payload.roles against the configured roles; an absent value passes. authz.validateRoles:roles reads payload.roles, the shape authn.createUser and authn.updateUser accept → Rename a user or set their roles (a role change ends their sessions) → Queue event "user.updated" for the subscribed handler pipelines; the worker delivers it after this run → Deliver the events this run queued, before the response; whatever is left over stays for the worker (adds `_events` to the result) */
        patch: operations["updateUser"];
        trace?: never;
    };
    "/users/{id}/activate": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission users.manage → Require that the session's password was checked within the last 300 seconds, at login or through authn.confirmPassword; otherwise 403 REAUTH_REQUIRED → Activate a user → Queue event "user.activated" for the subscribed handler pipelines; the worker delivers it after this run → Deliver the events this run queued, before the response; whatever is left over stays for the worker (adds `_events` to the result) */
        post: operations["activateUser"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/users/{id}/deactivate": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission users.manage → Require that the session's password was checked within the last 300 seconds, at login or through authn.confirmPassword; otherwise 403 REAUTH_REQUIRED → Deactivate a user (ends their sessions) → Queue event "user.deactivated" for the subscribed handler pipelines; the worker delivers it after this run → Deliver the events this run queued, before the response; whatever is left over stays for the worker (adds `_events` to the result) */
        post: operations["deactivateUser"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/users/{id}/password": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission users.manage → Require that the session's password was checked within the last 300 seconds, at login or through authn.confirmPassword; otherwise 403 REAUTH_REQUIRED → Set another user's password (ends their sessions); one's own password changes only through changePassword → Queue event "user.passwordSet" for the subscribed handler pipelines; the worker delivers it after this run → Deliver the events this run queued, before the response; whatever is left over stays for the worker (adds `_events` to the result) */
        put: operations["setPassword"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/users/{id}/second-factor": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission users.manage → Require that the session's password was checked within the last 300 seconds, at login or through authn.confirmPassword; otherwise 403 REAUTH_REQUIRED → End every session of the user in params.id, e.g. after its second factor was reset; the caller's own id is refused → Remove another user's second factor and answer the one-time enrollment code its owner needs to set up a new one; run it after a step that ends that user's sessions → Queue event "user.secondFactorReset" for the subscribed handler pipelines; the worker delivers it after this run → Deliver the events this run queued, before the response; whatever is left over stays for the worker (adds `_events` to the result) */
        delete: operations["resetSecondFactor"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/users/roles": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission users.manage → The configured role names, in config order */
        get: operations["listAssignableRoles"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/users/second-factor": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission users.manage → The ids of the users with a confirmed second factor */
        get: operations["secondFactorUsers"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/users/second-factor/states": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Require a valid session; a state-changing request authenticated by the session cookie must come from the same origin → Requires a signed-in caller holding at least one configured role; an account without one may only run the pipelines rolelessPipelines names → Requires permission users.manage → The second-factor state of every user with a stored factor, by user id: confirmed, pending (set up or reset, not confirmed yet) or none; a user missing from it has none. The step checks no permission itself: a pipeline puts authz.require:users.manage in front of it */
        get: operations["secondFactorStates"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
}
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        Error: {
            code: string;
            details?: {
                [key: string]: unknown;
            };
            error: string;
            retryable: boolean;
            /** Format: uuid */
            runId: string;
            step?: string;
        };
        getMedia: {
            alt: string | null;
            available: boolean;
            contentType: string;
            createdAt: number;
            description: string | null;
            filename: string;
            focus: {
                h: number;
                w: number;
                x: number;
                y: number;
            } | null;
            folder: string;
            framing: {
                /** @description manual crops keyed by reduced ratio, e.g. "16:9" */
                crops: {
                    [key: string]: {
                        h: number;
                        w: number;
                        x: number;
                        y: number;
                    };
                };
                focus: {
                    h: number;
                    w: number;
                    x: number;
                    y: number;
                } | null;
                /** @description height of the original after its EXIF orientation */
                height: number | null;
                ratios: {
                    crop: {
                        height: number;
                        left: number;
                        top: number;
                        width: number;
                    } | null;
                    fits: boolean;
                    key: string;
                    manual: boolean;
                    sizes: string[];
                }[];
                /** @description width of the original after its EXIF orientation, which the rectangles and pixel crops refer to */
                width: number | null;
            };
            height: number | null;
            id: string;
            /** @description the file's one public URL, <publicPath>/<id>/<name>; the name is fixed at upload, so renaming or moving the item never changes it */
            path: string;
            /** @description who made the file; anything but human is flagged on download (X-Content-Provenance); an upload without provenance is recorded as unknown */
            provenance: {
                at?: number;
                model?: string;
                /** @enum {string} */
                origin: "human" | "ai" | "mixed" | "unknown";
                tool?: string;
            };
            size: number;
            /** @description the origin of each text in the answer's locale; null for a text without a recorded origin. Separate from provenance, which describes the file */
            textOrigin: {
                alt: {
                    /**
                     * @description ai: generated and taken over unchanged; mixed: generated, then edited
                     * @enum {string}
                     */
                    kind: "ai" | "mixed";
                    model: string;
                    tool: string;
                } | null;
                description: {
                    /**
                     * @description ai: generated and taken over unchanged; mixed: generated, then edited
                     * @enum {string}
                     */
                    kind: "ai" | "mixed";
                    model: string;
                    tool: string;
                } | null;
                title: {
                    /**
                     * @description ai: generated and taken over unchanged; mixed: generated, then edited
                     * @enum {string}
                     */
                    kind: "ai" | "mixed";
                    model: string;
                    tool: string;
                } | null;
            };
            title: string | null;
            updatedAt: number;
            variantCounts: {
                done: number;
                error: number;
                failed: number;
                pending: number;
            };
            variants: {
                bytes: number;
                /** @description the crop of the oriented original that the bytes at path show; null for the whole image or the centred cut of the size's ratio, up to a pixel per edge */
                crop: {
                    height: number;
                    left: number;
                    top: number;
                    width: number;
                } | null;
                format: string;
                height: number;
                path: string;
                size: string;
                /** @enum {string} */
                state: "pending" | "done" | "error" | "failed";
                width: number;
            }[];
            width: number | null;
        };
        "getMedia.anonymous": {
            alt: string | null;
            contentType: string;
            description: string | null;
            filename: string;
            focus: {
                h: number;
                w: number;
                x: number;
                y: number;
            } | null;
            framing: {
                /** @description height of the original after its EXIF orientation */
                height: number | null;
                /** @description width of the original after its EXIF orientation, which the rectangles and pixel crops refer to */
                width: number | null;
            };
            height: number | null;
            id: string;
            /** @description the file's one public URL, <publicPath>/<id>/<name>; the name is fixed at upload, so renaming or moving the item never changes it */
            path: string;
            /** @description who made the file; anything but human is flagged on download (X-Content-Provenance); an upload without provenance is recorded as unknown */
            provenance: {
                at?: number;
                model?: string;
                /** @enum {string} */
                origin: "human" | "ai" | "mixed" | "unknown";
                tool?: string;
            };
            size: number;
            /** @description the origin of each text in the answer's locale; null for a text without a recorded origin. Separate from provenance, which describes the file */
            textOrigin: {
                alt: {
                    /**
                     * @description ai: generated and taken over unchanged; mixed: generated, then edited
                     * @enum {string}
                     */
                    kind: "ai" | "mixed";
                    model: string;
                    tool: string;
                } | null;
                description: {
                    /**
                     * @description ai: generated and taken over unchanged; mixed: generated, then edited
                     * @enum {string}
                     */
                    kind: "ai" | "mixed";
                    model: string;
                    tool: string;
                } | null;
                title: {
                    /**
                     * @description ai: generated and taken over unchanged; mixed: generated, then edited
                     * @enum {string}
                     */
                    kind: "ai" | "mixed";
                    model: string;
                    tool: string;
                } | null;
            };
            title: string | null;
            variants: {
                /** @description the crop of the oriented original that the bytes at path show; null for the whole image or the centred cut of the size's ratio, up to a pixel per edge */
                crop: {
                    height: number;
                    left: number;
                    top: number;
                    width: number;
                } | null;
                format: string;
                height: number;
                path: string;
                size: string;
                width: number;
            }[];
            width: number | null;
        };
        getRedirects: {
            /** @description origin locale per field, only with fallback */
            _locales?: {
                [key: string]: string;
            };
            /** @description per locale: required localized fields present */
            _translations?: {
                [key: string]: boolean;
            };
            /** @description absent while the single was never stored; its fields are null then */
            createdAt?: number;
            /** @description absent while the single was never stored; its fields are null then */
            id?: string;
            rules?: unknown | null;
            /** @description absent while the single was never stored; its fields are null then */
            updatedAt?: number;
        };
        "getRedirects.anonymous": {
            /** @description origin locale per field, only with fallback */
            _locales?: {
                [key: string]: string;
            };
            /** @description per locale: required localized fields present */
            _translations?: {
                [key: string]: boolean;
            };
            /** @description absent while the single was never stored; its fields are null then */
            id?: string;
            rules?: unknown | null;
        };
        getSettings: {
            /** @description internal references by target id after site.resolveLinks; absent when the document has no internal references to resolve */
            _links?: {
                [key: string]: {
                    broken?: boolean;
                    locale?: string;
                    path?: string;
                };
            };
            /** @description origin locale per field, only with fallback */
            _locales?: {
                [key: string]: string;
            };
            /** @description per locale: required localized fields present */
            _translations?: {
                [key: string]: boolean;
            };
            /** @description absent while the single was never stored; its fields are null then */
            createdAt?: number;
            description?: string | null;
            /** @description absent while the single was never stored; its fields are null then */
            id?: string;
            mounts?: unknown | null;
            navigation?: unknown | null;
            title?: string | null;
            titlePosition?: ("suffix" | "prefix") | null;
            titleSeparator?: string | null;
            /** @description absent while the single was never stored; its fields are null then */
            updatedAt?: number;
        };
        "getSettings.anonymous": {
            /** @description internal references by target id after site.resolveLinks; absent when the document has no internal references to resolve */
            _links?: {
                [key: string]: {
                    broken?: boolean;
                    locale?: string;
                    path?: string;
                };
            };
            /** @description origin locale per field, only with fallback */
            _locales?: {
                [key: string]: string;
            };
            /** @description per locale: required localized fields present */
            _translations?: {
                [key: string]: boolean;
            };
            description?: string | null;
            /** @description absent while the single was never stored; its fields are null then */
            id?: string;
            navigation?: unknown | null;
            title?: string | null;
            titlePosition?: ("suffix" | "prefix") | null;
            titleSeparator?: string | null;
        };
        listBlog: {
            items: {
                /** @description origin locale per field, only with fallback */
                _locales?: {
                    [key: string]: string;
                };
                /** @description public path per locale; null where the document is not reachable (site.attachPaths without ?reachable: not valid) */
                _paths: {
                    [key: string]: string | null;
                };
                /** @description per locale: required localized fields present */
                _translations?: {
                    [key: string]: boolean;
                };
                blockAliases?: unknown | null;
                body?: unknown | null;
                createdAt: number;
                days?: unknown | null;
                doors?: string | null;
                hours?: unknown | null;
                id: string;
                period?: unknown | null;
                seo?: unknown | null;
                slug?: string | null;
                starts?: number | null;
                status?: ("draft" | "finished" | "published") | null;
                title?: string | null;
                updatedAt: number;
                zone?: string | null;
            }[];
            total: number;
        };
        "listBlog.anonymous": {
            items: {
                /** @description origin locale per field, only with fallback */
                _locales?: {
                    [key: string]: string;
                };
                /** @description public path per locale; null where the document is not reachable (site.attachPaths without ?reachable: not valid) */
                _paths: {
                    [key: string]: string | null;
                };
                /** @description per locale: required localized fields present */
                _translations?: {
                    [key: string]: boolean;
                };
                body?: unknown | null;
                days?: unknown | null;
                doors?: string | null;
                hours?: unknown | null;
                id: string;
                period?: unknown | null;
                seo?: unknown | null;
                slug?: string | null;
                starts?: number | null;
                status?: ("draft" | "finished" | "published") | null;
                title?: string | null;
                zone?: string | null;
            }[];
            total: number;
        };
        listMedia: {
            items: {
                alt: string | null;
                available: boolean;
                contentType: string;
                createdAt: number;
                description: string | null;
                filename: string;
                focus: {
                    h: number;
                    w: number;
                    x: number;
                    y: number;
                } | null;
                folder: string;
                framing: {
                    /** @description manual crops keyed by reduced ratio, e.g. "16:9" */
                    crops: {
                        [key: string]: {
                            h: number;
                            w: number;
                            x: number;
                            y: number;
                        };
                    };
                    focus: {
                        h: number;
                        w: number;
                        x: number;
                        y: number;
                    } | null;
                    /** @description height of the original after its EXIF orientation */
                    height: number | null;
                    ratios: {
                        crop: {
                            height: number;
                            left: number;
                            top: number;
                            width: number;
                        } | null;
                        fits: boolean;
                        key: string;
                        manual: boolean;
                        sizes: string[];
                    }[];
                    /** @description width of the original after its EXIF orientation, which the rectangles and pixel crops refer to */
                    width: number | null;
                };
                height: number | null;
                id: string;
                /** @description the file's one public URL, <publicPath>/<id>/<name>; the name is fixed at upload, so renaming or moving the item never changes it */
                path: string;
                /** @description who made the file; anything but human is flagged on download (X-Content-Provenance); an upload without provenance is recorded as unknown */
                provenance: {
                    at?: number;
                    model?: string;
                    /** @enum {string} */
                    origin: "human" | "ai" | "mixed" | "unknown";
                    tool?: string;
                };
                size: number;
                /** @description the origin of each text in the answer's locale; null for a text without a recorded origin. Separate from provenance, which describes the file */
                textOrigin: {
                    alt: {
                        /**
                         * @description ai: generated and taken over unchanged; mixed: generated, then edited
                         * @enum {string}
                         */
                        kind: "ai" | "mixed";
                        model: string;
                        tool: string;
                    } | null;
                    description: {
                        /**
                         * @description ai: generated and taken over unchanged; mixed: generated, then edited
                         * @enum {string}
                         */
                        kind: "ai" | "mixed";
                        model: string;
                        tool: string;
                    } | null;
                    title: {
                        /**
                         * @description ai: generated and taken over unchanged; mixed: generated, then edited
                         * @enum {string}
                         */
                        kind: "ai" | "mixed";
                        model: string;
                        tool: string;
                    } | null;
                };
                title: string | null;
                updatedAt: number;
                variantCounts: {
                    done: number;
                    error: number;
                    failed: number;
                    pending: number;
                };
                variants: {
                    bytes: number;
                    /** @description the crop of the oriented original that the bytes at path show; null for the whole image or the centred cut of the size's ratio, up to a pixel per edge */
                    crop: {
                        height: number;
                        left: number;
                        top: number;
                        width: number;
                    } | null;
                    format: string;
                    height: number;
                    path: string;
                    size: string;
                    /** @enum {string} */
                    state: "pending" | "done" | "error" | "failed";
                    width: number;
                }[];
                width: number | null;
            }[];
            total: number;
        };
        "listMedia.anonymous": {
            items: {
                alt: string | null;
                contentType: string;
                description: string | null;
                filename: string;
                focus: {
                    h: number;
                    w: number;
                    x: number;
                    y: number;
                } | null;
                framing: {
                    /** @description height of the original after its EXIF orientation */
                    height: number | null;
                    /** @description width of the original after its EXIF orientation, which the rectangles and pixel crops refer to */
                    width: number | null;
                };
                height: number | null;
                id: string;
                /** @description the file's one public URL, <publicPath>/<id>/<name>; the name is fixed at upload, so renaming or moving the item never changes it */
                path: string;
                /** @description who made the file; anything but human is flagged on download (X-Content-Provenance); an upload without provenance is recorded as unknown */
                provenance: {
                    at?: number;
                    model?: string;
                    /** @enum {string} */
                    origin: "human" | "ai" | "mixed" | "unknown";
                    tool?: string;
                };
                size: number;
                /** @description the origin of each text in the answer's locale; null for a text without a recorded origin. Separate from provenance, which describes the file */
                textOrigin: {
                    alt: {
                        /**
                         * @description ai: generated and taken over unchanged; mixed: generated, then edited
                         * @enum {string}
                         */
                        kind: "ai" | "mixed";
                        model: string;
                        tool: string;
                    } | null;
                    description: {
                        /**
                         * @description ai: generated and taken over unchanged; mixed: generated, then edited
                         * @enum {string}
                         */
                        kind: "ai" | "mixed";
                        model: string;
                        tool: string;
                    } | null;
                    title: {
                        /**
                         * @description ai: generated and taken over unchanged; mixed: generated, then edited
                         * @enum {string}
                         */
                        kind: "ai" | "mixed";
                        model: string;
                        tool: string;
                    } | null;
                };
                title: string | null;
                variants: {
                    /** @description the crop of the oriented original that the bytes at path show; null for the whole image or the centred cut of the size's ratio, up to a pixel per edge */
                    crop: {
                        height: number;
                        left: number;
                        top: number;
                        width: number;
                    } | null;
                    format: string;
                    height: number;
                    path: string;
                    size: string;
                    width: number;
                }[];
                width: number | null;
            }[];
            total: number;
        };
        listPages: {
            items: {
                /** @description origin locale per field, only with fallback */
                _locales?: {
                    [key: string]: string;
                };
                /** @description public path per locale; null where the document is not reachable (site.attachPaths without ?reachable: not valid) */
                _paths: {
                    [key: string]: string | null;
                };
                /** @description per locale: required localized fields present */
                _translations?: {
                    [key: string]: boolean;
                };
                accent?: string | null;
                blockAliases?: unknown | null;
                body?: unknown | null;
                createdAt: number;
                id: string;
                layout?: string | null;
                parent?: string | null;
                seo?: unknown | null;
                shareImage?: string | null;
                slug?: string | null;
                status?: ("draft" | "finished" | "published") | null;
                title?: string | null;
                updatedAt: number;
            }[];
            total: number;
        };
        "listPages.anonymous": {
            items: {
                /** @description origin locale per field, only with fallback */
                _locales?: {
                    [key: string]: string;
                };
                /** @description public path per locale; null where the document is not reachable (site.attachPaths without ?reachable: not valid) */
                _paths: {
                    [key: string]: string | null;
                };
                /** @description per locale: required localized fields present */
                _translations?: {
                    [key: string]: boolean;
                };
                accent?: string | null;
                body?: unknown | null;
                id: string;
                layout?: string | null;
                seo?: unknown | null;
                shareImage?: string | null;
                slug?: string | null;
                status?: ("draft" | "finished" | "published") | null;
                title?: string | null;
            }[];
            total: number;
        };
        readBlog: {
            /** @description origin locale per field, only with fallback */
            _locales?: {
                [key: string]: string;
            };
            /** @description public path per locale; null where the document is not reachable (site.attachPaths without ?reachable: not valid) */
            _paths: {
                [key: string]: string | null;
            };
            /** @description per locale: required localized fields present */
            _translations?: {
                [key: string]: boolean;
            };
            blockAliases?: unknown | null;
            body?: unknown | null;
            createdAt: number;
            days?: unknown | null;
            doors?: string | null;
            hours?: unknown | null;
            id: string;
            period?: unknown | null;
            seo?: unknown | null;
            slug?: string | null;
            starts?: number | null;
            status?: ("draft" | "finished" | "published") | null;
            title?: string | null;
            updatedAt: number;
            zone?: string | null;
        };
        "readBlog.anonymous": {
            /** @description origin locale per field, only with fallback */
            _locales?: {
                [key: string]: string;
            };
            /** @description public path per locale; null where the document is not reachable (site.attachPaths without ?reachable: not valid) */
            _paths: {
                [key: string]: string | null;
            };
            /** @description per locale: required localized fields present */
            _translations?: {
                [key: string]: boolean;
            };
            body?: unknown | null;
            days?: unknown | null;
            doors?: string | null;
            hours?: unknown | null;
            id: string;
            period?: unknown | null;
            seo?: unknown | null;
            slug?: string | null;
            starts?: number | null;
            status?: ("draft" | "finished" | "published") | null;
            title?: string | null;
            zone?: string | null;
        };
        readPage: {
            /** @description origin locale per field, only with fallback */
            _locales?: {
                [key: string]: string;
            };
            /** @description public path per locale; null where the document is not reachable (site.attachPaths without ?reachable: not valid) */
            _paths: {
                [key: string]: string | null;
            };
            /** @description per locale: required localized fields present */
            _translations?: {
                [key: string]: boolean;
            };
            accent?: string | null;
            blockAliases?: unknown | null;
            body?: unknown | null;
            createdAt: number;
            id: string;
            layout?: string | null;
            parent?: string | null;
            seo?: unknown | null;
            shareImage?: string | null;
            slug?: string | null;
            status?: ("draft" | "finished" | "published") | null;
            title?: string | null;
            updatedAt: number;
        };
        "readPage.anonymous": {
            /** @description origin locale per field, only with fallback */
            _locales?: {
                [key: string]: string;
            };
            /** @description public path per locale; null where the document is not reachable (site.attachPaths without ?reachable: not valid) */
            _paths: {
                [key: string]: string | null;
            };
            /** @description per locale: required localized fields present */
            _translations?: {
                [key: string]: boolean;
            };
            accent?: string | null;
            body?: unknown | null;
            id: string;
            layout?: string | null;
            seo?: unknown | null;
            shareImage?: string | null;
            slug?: string | null;
            status?: ("draft" | "finished" | "published") | null;
            title?: string | null;
        };
        renderRedirects: {
            from: string;
            pattern: string;
            /** @enum {integer} */
            status: 301 | 302 | 307 | 308;
            target: string;
        }[];
        "renderRedirects.anonymous": {
            from: string;
            pattern: string;
            /** @enum {integer} */
            status: 301 | 302 | 307 | 308;
            target: string;
        }[];
        resolveBlog: {
            /** @description internal references by target id after site.resolveLinks; absent when the document has no internal references to resolve */
            _links?: {
                [key: string]: {
                    broken?: boolean;
                    locale?: string;
                    path?: string;
                };
            };
            /** @description effective locale of a site-resolved document */
            _locale?: string;
            /** @description origin locale per field, only with fallback */
            _locales?: {
                [key: string]: string;
            };
            /** @description public path per locale; null where the document is not reachable (site.attachPaths without ?reachable: not valid) */
            _paths?: {
                [key: string]: string | null;
            };
            /** @description per locale: required localized fields present */
            _translations?: {
                [key: string]: boolean;
            };
            blockAliases?: unknown | null;
            body?: unknown | null;
            createdAt: number;
            days?: unknown | null;
            doors?: string | null;
            hours?: unknown | null;
            id: string;
            period?: unknown | null;
            seo?: unknown | null;
            slug?: string | null;
            starts?: number | null;
            status?: ("draft" | "finished" | "published") | null;
            title?: string | null;
            updatedAt: number;
            zone?: string | null;
        };
        "resolveBlog.anonymous": {
            /** @description internal references by target id after site.resolveLinks; absent when the document has no internal references to resolve */
            _links?: {
                [key: string]: {
                    broken?: boolean;
                    locale?: string;
                    path?: string;
                };
            };
            /** @description effective locale of a site-resolved document */
            _locale?: string;
            /** @description origin locale per field, only with fallback */
            _locales?: {
                [key: string]: string;
            };
            /** @description public path per locale; null where the document is not reachable (site.attachPaths without ?reachable: not valid) */
            _paths?: {
                [key: string]: string | null;
            };
            /** @description per locale: required localized fields present */
            _translations?: {
                [key: string]: boolean;
            };
            body?: unknown | null;
            days?: unknown | null;
            doors?: string | null;
            hours?: unknown | null;
            id: string;
            period?: unknown | null;
            seo?: unknown | null;
            slug?: string | null;
            starts?: number | null;
            status?: ("draft" | "finished" | "published") | null;
            title?: string | null;
            zone?: string | null;
        };
        resolvePage: {
            /** @description internal references by target id after site.resolveLinks; absent when the document has no internal references to resolve */
            _links?: {
                [key: string]: {
                    broken?: boolean;
                    locale?: string;
                    path?: string;
                };
            };
            /** @description effective locale of a site-resolved document */
            _locale?: string;
            /** @description origin locale per field, only with fallback */
            _locales?: {
                [key: string]: string;
            };
            /** @description public path per locale; null where the document is not reachable (site.attachPaths without ?reachable: not valid) */
            _paths?: {
                [key: string]: string | null;
            };
            /** @description per locale: required localized fields present */
            _translations?: {
                [key: string]: boolean;
            };
            accent?: string | null;
            blockAliases?: unknown | null;
            body?: unknown | null;
            createdAt: number;
            id: string;
            layout?: string | null;
            parent?: string | null;
            seo?: unknown | null;
            shareImage?: string | null;
            slug?: string | null;
            status?: ("draft" | "finished" | "published") | null;
            title?: string | null;
            updatedAt: number;
        } | {
            redirect: {
                /** @enum {integer} */
                status: 301 | 302 | 307 | 308;
                to: string;
            };
        } | {
            route: {
                type: string;
            };
        };
        "resolvePage.anonymous": {
            /** @description internal references by target id after site.resolveLinks; absent when the document has no internal references to resolve */
            _links?: {
                [key: string]: {
                    broken?: boolean;
                    locale?: string;
                    path?: string;
                };
            };
            /** @description effective locale of a site-resolved document */
            _locale?: string;
            /** @description origin locale per field, only with fallback */
            _locales?: {
                [key: string]: string;
            };
            /** @description public path per locale; null where the document is not reachable (site.attachPaths without ?reachable: not valid) */
            _paths?: {
                [key: string]: string | null;
            };
            /** @description per locale: required localized fields present */
            _translations?: {
                [key: string]: boolean;
            };
            accent?: string | null;
            body?: unknown | null;
            id: string;
            layout?: string | null;
            seo?: unknown | null;
            shareImage?: string | null;
            slug?: string | null;
            status?: ("draft" | "finished" | "published") | null;
            title?: string | null;
        } | {
            redirect: {
                /** @enum {integer} */
                status: 301 | 302 | 307 | 308;
                to: string;
            };
        } | {
            route: {
                type: string;
            };
        };
        setMediaFraming: {
            alt: string | null;
            available: boolean;
            contentType: string;
            createdAt: number;
            description: string | null;
            filename: string;
            focus: {
                h: number;
                w: number;
                x: number;
                y: number;
            } | null;
            folder: string;
            framing: {
                /** @description manual crops keyed by reduced ratio, e.g. "16:9" */
                crops: {
                    [key: string]: {
                        h: number;
                        w: number;
                        x: number;
                        y: number;
                    };
                };
                focus: {
                    h: number;
                    w: number;
                    x: number;
                    y: number;
                } | null;
                /** @description height of the original after its EXIF orientation */
                height: number | null;
                ratios: {
                    crop: {
                        height: number;
                        left: number;
                        top: number;
                        width: number;
                    } | null;
                    fits: boolean;
                    key: string;
                    manual: boolean;
                    sizes: string[];
                }[];
                /** @description width of the original after its EXIF orientation, which the rectangles and pixel crops refer to */
                width: number | null;
            };
            height: number | null;
            id: string;
            /** @description the file's one public URL, <publicPath>/<id>/<name>; the name is fixed at upload, so renaming or moving the item never changes it */
            path: string;
            /** @description who made the file; anything but human is flagged on download (X-Content-Provenance); an upload without provenance is recorded as unknown */
            provenance: {
                at?: number;
                model?: string;
                /** @enum {string} */
                origin: "human" | "ai" | "mixed" | "unknown";
                tool?: string;
            };
            size: number;
            /** @description the origin of each text in the answer's locale; null for a text without a recorded origin. Separate from provenance, which describes the file */
            textOrigin: {
                alt: {
                    /**
                     * @description ai: generated and taken over unchanged; mixed: generated, then edited
                     * @enum {string}
                     */
                    kind: "ai" | "mixed";
                    model: string;
                    tool: string;
                } | null;
                description: {
                    /**
                     * @description ai: generated and taken over unchanged; mixed: generated, then edited
                     * @enum {string}
                     */
                    kind: "ai" | "mixed";
                    model: string;
                    tool: string;
                } | null;
                title: {
                    /**
                     * @description ai: generated and taken over unchanged; mixed: generated, then edited
                     * @enum {string}
                     */
                    kind: "ai" | "mixed";
                    model: string;
                    tool: string;
                } | null;
            };
            title: string | null;
            updatedAt: number;
            variantCounts: {
                done: number;
                error: number;
                failed: number;
                pending: number;
            };
            variants: {
                bytes: number;
                /** @description the crop of the oriented original that the bytes at path show; null for the whole image or the centred cut of the size's ratio, up to a pixel per edge */
                crop: {
                    height: number;
                    left: number;
                    top: number;
                    width: number;
                } | null;
                format: string;
                height: number;
                path: string;
                size: string;
                /** @enum {string} */
                state: "pending" | "done" | "error" | "failed";
                width: number;
            }[];
            width: number | null;
        };
        "setMediaFraming.anonymous": {
            alt: string | null;
            contentType: string;
            description: string | null;
            filename: string;
            focus: {
                h: number;
                w: number;
                x: number;
                y: number;
            } | null;
            framing: {
                /** @description height of the original after its EXIF orientation */
                height: number | null;
                /** @description width of the original after its EXIF orientation, which the rectangles and pixel crops refer to */
                width: number | null;
            };
            height: number | null;
            id: string;
            /** @description the file's one public URL, <publicPath>/<id>/<name>; the name is fixed at upload, so renaming or moving the item never changes it */
            path: string;
            /** @description who made the file; anything but human is flagged on download (X-Content-Provenance); an upload without provenance is recorded as unknown */
            provenance: {
                at?: number;
                model?: string;
                /** @enum {string} */
                origin: "human" | "ai" | "mixed" | "unknown";
                tool?: string;
            };
            size: number;
            /** @description the origin of each text in the answer's locale; null for a text without a recorded origin. Separate from provenance, which describes the file */
            textOrigin: {
                alt: {
                    /**
                     * @description ai: generated and taken over unchanged; mixed: generated, then edited
                     * @enum {string}
                     */
                    kind: "ai" | "mixed";
                    model: string;
                    tool: string;
                } | null;
                description: {
                    /**
                     * @description ai: generated and taken over unchanged; mixed: generated, then edited
                     * @enum {string}
                     */
                    kind: "ai" | "mixed";
                    model: string;
                    tool: string;
                } | null;
                title: {
                    /**
                     * @description ai: generated and taken over unchanged; mixed: generated, then edited
                     * @enum {string}
                     */
                    kind: "ai" | "mixed";
                    model: string;
                    tool: string;
                } | null;
            };
            title: string | null;
            variants: {
                /** @description the crop of the oriented original that the bytes at path show; null for the whole image or the centred cut of the size's ratio, up to a pixel per edge */
                crop: {
                    height: number;
                    left: number;
                    top: number;
                    width: number;
                } | null;
                format: string;
                height: number;
                path: string;
                size: string;
                width: number;
            }[];
            width: number | null;
        };
    };
    responses: never;
    parameters: never;
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type SchemaError = components['schemas']['Error'];
export type SchemaGetMedia = components['schemas']['getMedia'];
export type SchemaGetMediaAnonymous = components['schemas']['getMedia.anonymous'];
export type SchemaGetRedirects = components['schemas']['getRedirects'];
export type SchemaGetRedirectsAnonymous = components['schemas']['getRedirects.anonymous'];
export type SchemaGetSettings = components['schemas']['getSettings'];
export type SchemaGetSettingsAnonymous = components['schemas']['getSettings.anonymous'];
export type SchemaListBlog = components['schemas']['listBlog'];
export type SchemaListBlogAnonymous = components['schemas']['listBlog.anonymous'];
export type SchemaListMedia = components['schemas']['listMedia'];
export type SchemaListMediaAnonymous = components['schemas']['listMedia.anonymous'];
export type SchemaListPages = components['schemas']['listPages'];
export type SchemaListPagesAnonymous = components['schemas']['listPages.anonymous'];
export type SchemaReadBlog = components['schemas']['readBlog'];
export type SchemaReadBlogAnonymous = components['schemas']['readBlog.anonymous'];
export type SchemaReadPage = components['schemas']['readPage'];
export type SchemaReadPageAnonymous = components['schemas']['readPage.anonymous'];
export type SchemaRenderRedirects = components['schemas']['renderRedirects'];
export type SchemaRenderRedirectsAnonymous = components['schemas']['renderRedirects.anonymous'];
export type SchemaResolveBlog = components['schemas']['resolveBlog'];
export type SchemaResolveBlogAnonymous = components['schemas']['resolveBlog.anonymous'];
export type SchemaResolvePage = components['schemas']['resolvePage'];
export type SchemaResolvePageAnonymous = components['schemas']['resolvePage.anonymous'];
export type SchemaSetMediaFraming = components['schemas']['setMediaFraming'];
export type SchemaSetMediaFramingAnonymous = components['schemas']['setMediaFraming.anonymous'];
export type $defs = Record<string, never>;
export interface operations {
    serveSearchIndex: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                file: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description the file */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": string;
                };
            };
            /** @description no field grant on indexFile for a caller without an identity or a configured role */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the name is not the file of a delivered locale, the search is off or no export has written the file */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the blob store could not be read */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    listAllBlog: {
        parameters: {
            query?: {
                limit?: number;
                locale?: "de" | "en";
                offset?: number;
                sort?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: {
                            /** @description origin locale per field, only with fallback */
                            _locales?: {
                                [key: string]: string;
                            };
                            /** @description public path per locale; null where the document is not reachable (site.attachPaths without ?reachable: not valid) */
                            _paths: {
                                [key: string]: string | null;
                            };
                            /** @description per locale: required localized fields present */
                            _translations?: {
                                [key: string]: boolean;
                            };
                            blockAliases?: unknown | null;
                            body?: unknown | null;
                            createdAt: number;
                            days?: unknown | null;
                            doors?: string | null;
                            hours?: unknown | null;
                            id: string;
                            period?: unknown | null;
                            seo?: unknown | null;
                            slug?: string | null;
                            starts?: number | null;
                            status?: ("draft" | "finished" | "published") | null;
                            title?: string | null;
                            updatedAt: number;
                            zone?: string | null;
                        }[];
                        total: number;
                    };
                };
            };
            /** @description invalid limit, offset, sort or locale */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission blog.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    readAnyBlog: {
        parameters: {
            query?: {
                locale?: "de" | "en";
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @description origin locale per field, only with fallback */
                        _locales?: {
                            [key: string]: string;
                        };
                        /** @description public path per locale; null where the document is not reachable (site.attachPaths without ?reachable: not valid) */
                        _paths: {
                            [key: string]: string | null;
                        };
                        /** @description per locale: required localized fields present */
                        _translations?: {
                            [key: string]: boolean;
                        };
                        blockAliases?: unknown | null;
                        body?: unknown | null;
                        createdAt: number;
                        days?: unknown | null;
                        doors?: string | null;
                        hours?: unknown | null;
                        id: string;
                        period?: unknown | null;
                        seo?: unknown | null;
                        slug?: string | null;
                        starts?: number | null;
                        status?: ("draft" | "finished" | "published") | null;
                        title?: string | null;
                        updatedAt: number;
                        zone?: string | null;
                    };
                };
            };
            /** @description unknown locale */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission blog.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    blogRevisions: {
        parameters: {
            query?: {
                limit?: number;
                locale?: string;
                offset?: number;
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        head: string | null;
                        items: {
                            author: {
                                id: string | null;
                                name: string | null;
                            };
                            bytes: number;
                            collection: string;
                            createdAt: number;
                            documentId: string;
                            id: string;
                            /** @enum {string} */
                            kind: "save" | "restore";
                            label: string | null;
                            live: boolean;
                            locale: string;
                            parentId: string | null;
                            skipped: boolean;
                            status: string | null;
                        }[];
                        total: number;
                    };
                };
            };
            /** @description missing id */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission blog.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    blogRevision: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
                revisionId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        author: {
                            id: string | null;
                            name: string | null;
                        };
                        bytes: number;
                        collection: string;
                        createdAt: number;
                        documentId: string;
                        id: string;
                        /** @enum {string} */
                        kind: "save" | "restore";
                        label: string | null;
                        live: boolean;
                        locale: string;
                        parentId: string | null;
                        restore?: {
                            dropped: string[];
                            missing: string[];
                            revisionId: string;
                        };
                        skipped: boolean;
                        snapshot: Record<string, never> | null;
                        status: string | null;
                    };
                };
            };
            /** @description missing id or revisionId */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission blog.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no such revision */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    labelBlogRevision: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
                revisionId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    label: string | null;
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        author: {
                            id: string | null;
                            name: string | null;
                        };
                        bytes: number;
                        collection: string;
                        createdAt: number;
                        documentId: string;
                        id: string;
                        /** @enum {string} */
                        kind: "save" | "restore";
                        label: string | null;
                        live: boolean;
                        locale: string;
                        parentId: string | null;
                        skipped: boolean;
                        status: string | null;
                    };
                };
            };
            /** @description missing id or revisionId */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission blog.write */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no such revision */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    restoreBlogRevision: {
        parameters: {
            query: {
                expectedUpdatedAt: number;
                locale?: string;
            };
            header?: never;
            path: {
                id: string;
                revisionId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    blockAliases?: unknown | null;
                    body?: unknown | null;
                    days?: unknown | null;
                    doors?: string | null;
                    hours?: unknown | null;
                    /** @enum {string} */
                    locale?: "de" | "en";
                    period?: unknown | null;
                    seo?: unknown | null;
                    slug?: string | null;
                    starts?: number | null;
                    status?: ("draft" | "finished" | "published") | null;
                    title?: string | null;
                    zone?: string | null;
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        _events: {
                            pipelines: {
                                attempts: number;
                                dead: boolean;
                                error: string | null;
                                event: string;
                                pipeline: string;
                                /** @enum {string} */
                                status: "done" | "error" | "pending" | "queued";
                            }[];
                            /** @enum {string} */
                            status: "done" | "error" | "pending" | "queued";
                        };
                        /** @description origin locale per field, only with fallback */
                        _locales?: {
                            [key: string]: string;
                        };
                        /** @description per locale: required localized fields present */
                        _translations?: {
                            [key: string]: boolean;
                        };
                        blockAliases?: unknown | null;
                        body?: unknown | null;
                        createdAt: number;
                        days?: unknown | null;
                        doors?: string | null;
                        hours?: unknown | null;
                        id: string;
                        period?: unknown | null;
                        restore?: {
                            dropped: string[];
                            missing: string[];
                            revisionId: string;
                        };
                        seo?: unknown | null;
                        slug?: string | null;
                        starts?: number | null;
                        status?: ("draft" | "finished" | "published") | null;
                        title?: string | null;
                        updatedAt: number;
                        zone?: string | null;
                    };
                };
            };
            /** @description the path is reserved or starts with a locale code, or the written locale is published without a slug of its own */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission blog.write */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description another document holds the path */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description a migration failed (message names the migration, document and locale) */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the store is unavailable */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    transitionBlogFinish: {
        parameters: {
            query: {
                expectedUpdatedAt: number;
                locale?: string;
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    comment?: string;
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        _events: {
                            pipelines: {
                                attempts: number;
                                dead: boolean;
                                error: string | null;
                                event: string;
                                pipeline: string;
                                /** @enum {string} */
                                status: "done" | "error" | "pending" | "queued";
                            }[];
                            /** @enum {string} */
                            status: "done" | "error" | "pending" | "queued";
                        };
                        _workflow: {
                            actor: {
                                id: string | null;
                                name: string | null;
                            };
                            at: number;
                            collection: string;
                            comment: string | null;
                            documentId: string;
                            from: string;
                            id: string;
                            locale: string;
                            scheduledBy: {
                                id: string | null;
                                name: string | null;
                            } | null;
                            to: string;
                            transition: string;
                        };
                    };
                };
            };
            /** @description the path is reserved or starts with a locale code, or the written locale is published without a slug of its own */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission blog.write */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no such document */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description another document holds the path */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the store is unavailable */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    transitionBlogPublish: {
        parameters: {
            query: {
                expectedUpdatedAt: number;
                locale?: string;
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    comment?: string;
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        _events: {
                            pipelines: {
                                attempts: number;
                                dead: boolean;
                                error: string | null;
                                event: string;
                                pipeline: string;
                                /** @enum {string} */
                                status: "done" | "error" | "pending" | "queued";
                            }[];
                            /** @enum {string} */
                            status: "done" | "error" | "pending" | "queued";
                        };
                        _workflow: {
                            actor: {
                                id: string | null;
                                name: string | null;
                            };
                            at: number;
                            collection: string;
                            comment: string | null;
                            documentId: string;
                            from: string;
                            id: string;
                            locale: string;
                            scheduledBy: {
                                id: string | null;
                                name: string | null;
                            } | null;
                            to: string;
                            transition: string;
                        };
                    };
                };
            };
            /** @description the path is reserved or starts with a locale code, or the written locale is published without a slug of its own */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission blog.publish */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no such document */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description another document holds the path */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the store is unavailable */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    scheduleTransitionBlogPublish: {
        parameters: {
            query?: {
                locale?: string;
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description when the transition runs, in milliseconds since the epoch */
                    at: number;
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        at: number;
                        blocked: {
                            code: string;
                            details?: Record<string, never>;
                        } | null;
                        by: {
                            id: string | null;
                            name: string | null;
                        };
                        collection: string;
                        createdAt: number;
                        documentId: string;
                        id: string;
                        locale: string;
                        /** @enum {string} */
                        state: "pending" | "missed";
                        transition: string;
                    };
                };
            };
            /** @description missing id, or a time not in the future */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission blog.publish */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no such document or locale */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the transition does not start from the state the document will be in */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    unscheduleTransitionBlogPublish: {
        parameters: {
            query?: {
                locale?: string;
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        removed: boolean;
                    };
                };
            };
            /** @description missing id */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission blog.publish */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    transitionBlogReopen: {
        parameters: {
            query: {
                expectedUpdatedAt: number;
                locale?: string;
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    comment?: string;
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        _events: {
                            pipelines: {
                                attempts: number;
                                dead: boolean;
                                error: string | null;
                                event: string;
                                pipeline: string;
                                /** @enum {string} */
                                status: "done" | "error" | "pending" | "queued";
                            }[];
                            /** @enum {string} */
                            status: "done" | "error" | "pending" | "queued";
                        };
                        _workflow: {
                            actor: {
                                id: string | null;
                                name: string | null;
                            };
                            at: number;
                            collection: string;
                            comment: string | null;
                            documentId: string;
                            from: string;
                            id: string;
                            locale: string;
                            scheduledBy: {
                                id: string | null;
                                name: string | null;
                            } | null;
                            to: string;
                            transition: string;
                        };
                    };
                };
            };
            /** @description the path is reserved or starts with a locale code, or the written locale is published without a slug of its own */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission blog.write */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no such document */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description another document holds the path */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the store is unavailable */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    transitionBlogUnpublish: {
        parameters: {
            query: {
                expectedUpdatedAt: number;
                locale?: string;
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    comment?: string;
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        _events: {
                            pipelines: {
                                attempts: number;
                                dead: boolean;
                                error: string | null;
                                event: string;
                                pipeline: string;
                                /** @enum {string} */
                                status: "done" | "error" | "pending" | "queued";
                            }[];
                            /** @enum {string} */
                            status: "done" | "error" | "pending" | "queued";
                        };
                        _workflow: {
                            actor: {
                                id: string | null;
                                name: string | null;
                            };
                            at: number;
                            collection: string;
                            comment: string | null;
                            documentId: string;
                            from: string;
                            id: string;
                            locale: string;
                            scheduledBy: {
                                id: string | null;
                                name: string | null;
                            } | null;
                            to: string;
                            transition: string;
                        };
                    };
                };
            };
            /** @description the path is reserved or starts with a locale code, or the written locale is published without a slug of its own */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission blog.publish */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no such document */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description another document holds the path */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the store is unavailable */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    scheduleTransitionBlogUnpublish: {
        parameters: {
            query?: {
                locale?: string;
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description when the transition runs, in milliseconds since the epoch */
                    at: number;
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        at: number;
                        blocked: {
                            code: string;
                            details?: Record<string, never>;
                        } | null;
                        by: {
                            id: string | null;
                            name: string | null;
                        };
                        collection: string;
                        createdAt: number;
                        documentId: string;
                        id: string;
                        locale: string;
                        /** @enum {string} */
                        state: "pending" | "missed";
                        transition: string;
                    };
                };
            };
            /** @description missing id, or a time not in the future */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission blog.publish */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no such document or locale */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the transition does not start from the state the document will be in */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    unscheduleTransitionBlogUnpublish: {
        parameters: {
            query?: {
                locale?: string;
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        removed: boolean;
                    };
                };
            };
            /** @description missing id */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission blog.publish */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    blogWorkflow: {
        parameters: {
            query?: {
                locale?: string;
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        collection: string;
                        documentId: string;
                        locale: string;
                        options: {
                            blocked: {
                                code: string;
                                details?: Record<string, never>;
                            } | null;
                            to: string;
                            transition: string;
                        }[];
                        schedules: {
                            at: number;
                            blocked: {
                                code: string;
                                details?: Record<string, never>;
                            } | null;
                            by: {
                                id: string | null;
                                name: string | null;
                            };
                            collection: string;
                            createdAt: number;
                            documentId: string;
                            id: string;
                            locale: string;
                            /** @enum {string} */
                            state: "pending" | "missed";
                            transition: string;
                        }[];
                        state: string | null;
                    };
                };
            };
            /** @description missing id */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission blog.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no such document or locale */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    blogWorkflowHistory: {
        parameters: {
            query?: {
                limit?: number;
                locale?: string;
                offset?: number;
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: {
                            actor: {
                                id: string | null;
                                name: string | null;
                            };
                            at: number;
                            collection: string;
                            comment: string | null;
                            documentId: string;
                            from: string;
                            id: string;
                            locale: string;
                            scheduledBy: {
                                id: string | null;
                                name: string | null;
                            } | null;
                            to: string;
                            transition: string;
                        }[];
                        total: number;
                    };
                };
            };
            /** @description missing id */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission blog.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    previewBlogPath: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    id?: string;
                    locale?: string;
                    parent?: string | null;
                    slug: string;
                } & {
                    [key: string]: unknown;
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        conflict: {
                            id: string;
                            label: string;
                            locale: string;
                            path: string;
                            type: string;
                        } | null;
                        exposesParentSlug: {
                            id: string;
                            label: string;
                            type: string;
                        } | null;
                        path: string;
                        reachable: boolean;
                        reason: string | null;
                        reasonDetail?: {
                            /** @enum {string} */
                            code: "taken" | "reserved" | "locale" | "parentWithoutSlug" | "parentMissing";
                            reservedPath?: string;
                            segment?: string;
                        } | null;
                        shadows: {
                            id: string;
                            label: string;
                            path: string;
                            type: string;
                        }[];
                    };
                };
            };
            /** @description slug is missing */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission blog.write */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the store is unavailable */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    listBlogTrash: {
        parameters: {
            query?: {
                limit?: number;
                offset?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: {
                            deletedAt: number;
                            deletedBy: {
                                id: string | null;
                                name: string | null;
                            };
                            documentId: string;
                            /** @description deletedAt plus trashRetentionDays; from then on content.selectExpiredTrash selects the entry */
                            expiresAt: number;
                            /** @description the plain fields (text, slug, enum, number, boolean, date, ref) at the time of deletion; json and richtext are left out */
                            fields: Record<string, never>;
                            id: string;
                            /**
                             * @description `document` for a deleted document, `translation` for a translation removed from a stored document
                             * @enum {string}
                             */
                            kind: "document" | "translation";
                            locale: string | null;
                            /** @description the entries of the other locales of a deleted document, which a purge takes along */
                            translations: {
                                id: string;
                                locale: string | null;
                            }[];
                            type: string;
                        }[];
                        /** @description whether the entries record who deleted them (trashRecordsActor); without it every deletedBy is empty */
                        recordsActor: boolean;
                        total: number;
                    };
                };
            };
            /** @description invalid limit or offset */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission blog.write */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    restoreBlogFromTrash: {
        parameters: {
            query?: {
                confirmed?: boolean;
                locale?: string;
            };
            header?: never;
            path: {
                entry: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    blockAliases?: unknown | null;
                    body?: unknown | null;
                    days?: unknown | null;
                    doors?: string | null;
                    hours?: unknown | null;
                    /** @enum {string} */
                    locale?: "de" | "en";
                    period?: unknown | null;
                    seo?: unknown | null;
                    slug: string;
                    starts?: number | null;
                    /** @enum {string} */
                    status: "draft" | "finished" | "published";
                    title: string;
                    zone?: string | null;
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        _events: {
                            pipelines: {
                                attempts: number;
                                dead: boolean;
                                error: string | null;
                                event: string;
                                pipeline: string;
                                /** @enum {string} */
                                status: "done" | "error" | "pending" | "queued";
                            }[];
                            /** @enum {string} */
                            status: "done" | "error" | "pending" | "queued";
                        };
                        /** @description origin locale per field, only with fallback */
                        _locales?: {
                            [key: string]: string;
                        };
                        /** @description per locale: required localized fields present */
                        _translations?: {
                            [key: string]: boolean;
                        };
                        blockAliases?: unknown | null;
                        body?: unknown | null;
                        createdAt: number;
                        days?: unknown | null;
                        doors?: string | null;
                        hours?: unknown | null;
                        id: string;
                        period?: unknown | null;
                        seo?: unknown | null;
                        slug?: string | null;
                        starts?: number | null;
                        status?: ("draft" | "finished" | "published") | null;
                        title?: string | null;
                        updatedAt: number;
                        zone?: string | null;
                    };
                };
            };
            /** @description the path is reserved or starts with a locale code, or the written locale is published without a slug of its own */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission blog.write */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no such entry */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description another document holds the path */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the store is unavailable */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    restoreBlogTranslationFromTrash: {
        parameters: {
            query: {
                confirmed?: boolean;
                expectedUpdatedAt: number;
                locale?: string;
            };
            header?: never;
            path: {
                entry: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    blockAliases?: unknown | null;
                    body?: unknown | null;
                    days?: unknown | null;
                    doors?: string | null;
                    hours?: unknown | null;
                    /** @enum {string} */
                    locale?: "de" | "en";
                    period?: unknown | null;
                    seo?: unknown | null;
                    slug?: string | null;
                    starts?: number | null;
                    status?: ("draft" | "finished" | "published") | null;
                    title?: string | null;
                    zone?: string | null;
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        _events: {
                            pipelines: {
                                attempts: number;
                                dead: boolean;
                                error: string | null;
                                event: string;
                                pipeline: string;
                                /** @enum {string} */
                                status: "done" | "error" | "pending" | "queued";
                            }[];
                            /** @enum {string} */
                            status: "done" | "error" | "pending" | "queued";
                        };
                        /** @description origin locale per field, only with fallback */
                        _locales?: {
                            [key: string]: string;
                        };
                        /** @description per locale: required localized fields present */
                        _translations?: {
                            [key: string]: boolean;
                        };
                        blockAliases?: unknown | null;
                        body?: unknown | null;
                        createdAt: number;
                        days?: unknown | null;
                        doors?: string | null;
                        hours?: unknown | null;
                        id: string;
                        period?: unknown | null;
                        seo?: unknown | null;
                        slug?: string | null;
                        starts?: number | null;
                        status?: ("draft" | "finished" | "published") | null;
                        title?: string | null;
                        updatedAt: number;
                        zone?: string | null;
                    };
                };
            };
            /** @description the path is reserved or starts with a locale code, or the written locale is published without a slug of its own */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission blog.write */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no such entry */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description another document holds the path */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the store is unavailable */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    emptyBlogTrash: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        ids: string[];
                        skipped: {
                            id: string;
                            reason: string;
                        }[];
                    };
                };
            };
            /** @description no selection before it */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission blog.delete */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    purgeBlogTrash: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    ids: string[];
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        ids: string[];
                        skipped: {
                            id: string;
                            reason: string;
                        }[];
                    };
                };
            };
            /** @description no selection before it */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission blog.delete */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    eventsAbandon: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        abandoned: number;
                    };
                };
            };
            /** @description missing id */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission system.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no pending or running event with that id */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    eventsDead: {
        parameters: {
            query?: {
                limit?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: {
                            attempts: number;
                            availableAt: number;
                            createdAt: number;
                            error: string;
                            id: string;
                            name: string;
                            pipeline: string;
                            /** @enum {string} */
                            reason: "abandoned" | "crashed" | "failed";
                            runId: string;
                        }[];
                    };
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission system.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    eventsRetryOne: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        retried: number;
                    };
                };
            };
            /** @description missing id */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission system.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no dead event with that id */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the abandoned run of that event is still going in this process (`RUN_ALIVE`) */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    eventsDeliveryStatus: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        dead: number;
                        lastDeadAt: number | null;
                        /** @enum {string} */
                        scope: "store" | "process";
                        since: number | null;
                    };
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission system.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the queue could not be read */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    eventsRetryDead: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        retried: number;
                        skipped: number;
                    };
                };
            };
            /** @description invalid body */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission system.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    eventsRunning: {
        parameters: {
            query?: {
                limit?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: {
                            attempts: number;
                            createdAt: number;
                            id: string;
                            lane: string;
                            lockedAt: number;
                            lockedBy: string;
                            name: string;
                            pipeline: string;
                            runId: string;
                            startedAt: number | null;
                        }[];
                    };
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission system.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    eventsQueueStatus: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        dead: number;
                        done24h: number;
                        lanes: {
                            [key: string]: {
                                blocked: {
                                    event: string;
                                    id: string;
                                    pipeline: string;
                                    startedAt: number;
                                } | null;
                                oldestPendingAt: number | null;
                                pending: number;
                                running: number;
                            };
                        };
                        oldestPendingAt: number | null;
                        pending: number;
                        running: number;
                        worker: {
                            blocked: {
                                event: string;
                                id: string;
                                pipeline: string;
                                startedAt: number;
                            } | null;
                            lastTickAt: number | null;
                            running: boolean;
                        };
                    };
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission system.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    pruneImages: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    sizes: string[];
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        sizes: number;
                        variants: number;
                    };
                };
            };
            /** @description missing sizes, or a name is still declared or has neither variants nor retired paths */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission images.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    retryFailedImages: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    id?: string;
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        job: {
                            cursor: string;
                            done: number;
                            error: string | null;
                            failed: number;
                            finishedAt: number | null;
                            id: string;
                            startedAt: number;
                            /** @enum {string} */
                            state: "running" | "paused" | "done" | "error";
                            total: number;
                            updatedAt: number;
                        } | null;
                        media: number;
                        variants: number;
                    };
                };
            };
            /** @description invalid body */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission images.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description media item not found or not ready */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description images are shutting down */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    listImageSizes: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @enum {string} */
                        fit: "inside" | "cover";
                        /** @enum {string} */
                        format: "webp" | "original";
                        height?: number | null;
                        name: string;
                        quality: number;
                        /** @enum {string} */
                        source: "default" | "config" | "registered";
                        updatedAt: number;
                        width: number;
                    }[];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission images.read */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    registerImageSizes: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    sizes: {
                        /** @enum {string} */
                        fit?: "inside" | "cover";
                        /** @enum {string} */
                        format?: "webp" | "original";
                        height?: number;
                        name: string;
                        quality?: number;
                        width: number;
                    }[];
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @enum {string} */
                        fit: "inside" | "cover";
                        /** @enum {string} */
                        format: "webp" | "original";
                        height?: number | null;
                        name: string;
                        quality: number;
                        /** @enum {string} */
                        source: "default" | "config" | "registered";
                        updatedAt: number;
                        width: number;
                    }[];
                };
            };
            /** @description empty list or invalid size definition */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission images.write */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description a size collides with a config size */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    imagesStatus: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        failed: {
                            recent: {
                                attempts: number;
                                /**
                                 * @description the stable code of error; unknown for a row stored before codes were recorded
                                 * @enum {string}
                                 */
                                code: "undecodable" | "render-timeout" | "content-mismatch" | "render-crashed" | "render-over-memory" | "render-failed" | "empty-render" | "storage-write-failed" | "attempts-exhausted" | "unknown";
                                error: string | null;
                                mediaId: string;
                                size: string;
                                updatedAt: number;
                            }[];
                            variants: number;
                        };
                        job: {
                            cursor: string;
                            done: number;
                            error: string | null;
                            failed: number;
                            finishedAt: number | null;
                            id: string;
                            startedAt: number;
                            /** @enum {string} */
                            state: "running" | "paused" | "done" | "error";
                            total: number;
                            updatedAt: number;
                        } | null;
                        orphaned: {
                            sizes: string[];
                            variants: number;
                        };
                        registrySeen: boolean;
                        sizes: {
                            /** @enum {string} */
                            fit: "inside" | "cover";
                            /** @enum {string} */
                            format: "webp" | "original";
                            height?: number | null;
                            name: string;
                            quality: number;
                            /** @enum {string} */
                            source: "default" | "config" | "registered";
                            updatedAt: number;
                            used: boolean;
                            variants: {
                                done: number;
                                error: number;
                                failed: number;
                                pending: number;
                            };
                            width: number;
                        }[];
                    };
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission images.read */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    syncImages: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        cursor: string;
                        done: number;
                        error: string | null;
                        failed: number;
                        finishedAt: number | null;
                        id: string;
                        startedAt: number;
                        /** @enum {string} */
                        state: "running" | "paused" | "done" | "error";
                        total: number;
                        updatedAt: number;
                    };
                };
            };
            /** @description invalid body */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission images.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description a fresh job is already running */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    inboxMessages: {
        parameters: {
            query?: {
                limit?: number;
                offset?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: {
                            createdAt: number;
                            id: string;
                            params: {
                                [key: string]: string | number | boolean;
                            };
                            read: boolean;
                            type: string;
                        }[];
                        total: number;
                        unread: number;
                    };
                };
            };
            /** @description no signed-in caller */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description this account has no role */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    markInboxRead: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @enum {boolean} */
                    all?: true;
                    ids?: string[];
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        changed: number;
                        unread: number;
                    };
                };
            };
            /** @description neither ids nor all, or both, or more than 200 ids */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no signed-in caller */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description this account has no role */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    removeInboxMessages: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @enum {boolean} */
                    all?: true;
                    ids?: string[];
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        removed: number;
                        unread: number;
                    };
                };
            };
            /** @description neither ids nor all, or both, or more than 200 ids */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no signed-in caller */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description this account has no role */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    inboxUnread: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        unread: number;
                    };
                };
            };
            /** @description no signed-in caller */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description this account has no role */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    insightsManifest: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        contracts: string[];
                        core: {
                            version: string;
                        };
                        generatedAt: number;
                        modules: {
                            atomicScope: boolean;
                            config: {
                                schema: Record<string, never>;
                                variables: {
                                    default?: unknown;
                                    path: string;
                                    /** @description The value is withheld: the schema marks the variable secret, its key name looks like a credential, or an ancestor is redacted */
                                    redacted: boolean;
                                    required: boolean;
                                    secret: boolean;
                                    set: boolean;
                                    /** @description The name of the host layer that supplied the default; present only when the value comes from the module entry's defaults */
                                    source?: string;
                                    /**
                                     * @description set: the raw config carries the path; default: it does not and the value comes from the entry's host-supplied defaults or from this node's or an ancestor's default; missing: no value at all
                                     * @enum {string}
                                     */
                                    status: "set" | "default" | "missing";
                                    type: string;
                                    /** @description The effective value as a JSON snapshot: what the config sets, else the default; null when the variable is missing or redacted */
                                    value: unknown;
                                }[];
                            };
                            emits: string[];
                            eventHook: boolean;
                            name: string;
                            optional: string[];
                            provides: string[];
                            requires: string[];
                            steps: string[];
                            use: string;
                            version: string | null;
                        }[];
                        pipelines: {
                            name: string;
                            steps: {
                                atomic?: number;
                                description: {
                                    /** @enum {string} */
                                    anonymous?: "required";
                                    atomicSafe?: boolean;
                                    binary?: boolean;
                                    errors?: {
                                        [key: string]: string;
                                    };
                                    extendsItems?: {
                                        [key: string]: unknown;
                                    };
                                    extendsOutput?: {
                                        [key: string]: unknown;
                                    };
                                    input?: {
                                        [key: string]: unknown;
                                    };
                                    multipart?: boolean;
                                    narrows?: {
                                        answers: {
                                            [key: string]: string[];
                                        };
                                        /** @enum {string} */
                                        shape: "item" | "list" | "array" | "file";
                                    };
                                    output?: {
                                        [key: string]: unknown;
                                    };
                                    query?: {
                                        [key: string]: {
                                            [key: string]: unknown;
                                        };
                                    };
                                    reads: string[];
                                    /** @enum {string} */
                                    security?: "required" | "optional";
                                    summary: string;
                                    terminalOutput?: {
                                        [key: string]: unknown;
                                    };
                                    writes: string[];
                                };
                                module: string;
                                name: string;
                                spec: string;
                            }[];
                        }[];
                        steps: {
                            description: {
                                /** @enum {string} */
                                anonymous?: "required";
                                atomicSafe?: boolean;
                                binary?: boolean;
                                errors?: {
                                    [key: string]: string;
                                };
                                extendsItems?: {
                                    [key: string]: unknown;
                                };
                                extendsOutput?: {
                                    [key: string]: unknown;
                                };
                                input?: {
                                    [key: string]: unknown;
                                };
                                multipart?: boolean;
                                narrows?: {
                                    answers: {
                                        [key: string]: string[];
                                    };
                                    /** @enum {string} */
                                    shape: "item" | "list" | "array" | "file";
                                };
                                output?: {
                                    [key: string]: unknown;
                                };
                                query?: {
                                    [key: string]: {
                                        [key: string]: unknown;
                                    };
                                };
                                reads: string[];
                                /** @enum {string} */
                                security?: "required" | "optional";
                                summary: string;
                                terminalOutput?: {
                                    [key: string]: unknown;
                                };
                                writes: string[];
                            };
                            factory: boolean;
                            module: string;
                            name: string;
                        }[];
                        triggers: {
                            crons: {
                                expression: string;
                                pipeline: string;
                            }[];
                            events: {
                                event: string;
                                pipeline: string;
                            }[];
                            http: {
                                method: string;
                                path: string;
                                pipeline: string;
                            }[];
                        };
                        warnings: ({
                            /** @description The check that produced it; a minor release may add codes */
                            code: string;
                            message: string;
                        } & {
                            [key: string]: string;
                        })[];
                    };
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission insights.read */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    insightsStats: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        events: {
                            count: number;
                            lastAt: number | null;
                            name: string;
                        }[];
                        generatedAt: number;
                        pipelines: {
                            count: number;
                            errors: number;
                            failed: number;
                            lastAt: number | null;
                            name: string;
                            p50Ms: number;
                            p95Ms: number;
                        }[];
                        process: {
                            pid: number;
                            startedAt: number;
                            uptimeMs: number;
                        };
                        ratelimit: {
                            key: string;
                            remaining: number;
                            resetAt: number;
                        }[];
                        recentFailures: {
                            at: number;
                            code?: string;
                            /** @description The failure text a client would see, truncated; never a stack */
                            message?: string;
                            ms: number;
                            pipeline: string;
                            runId: string;
                            status: number;
                            step?: string;
                            trigger: {
                                kind: string;
                                name: string;
                            };
                        }[];
                        runs: {
                            active: number;
                            errors: number;
                            failed: number;
                            total: number;
                        };
                        steps: {
                            count: number;
                            errors: number;
                            failed: number;
                            p50Ms: number;
                            p95Ms: number;
                            pipeline: string;
                            step: string;
                        }[];
                    };
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission insights.read */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    brokenLinks: {
        parameters: {
            query?: {
                type?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        checkedAt: number | null;
                        error: string | null;
                        field: string;
                        fromId: string;
                        fromType: string;
                        locale: string;
                        ok: boolean | null;
                        status: number | null;
                        url: string;
                    }[];
                };
            };
            /** @description unknown type */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission pages.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    rebuildLinks: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        documents: number;
                        entries: number;
                    };
                };
            };
            /** @description invalid body */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission pages.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    exportMedia: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        conflicts: number;
                        missing: number;
                        skipped: number;
                        variants: {
                            skipped: number;
                            written: number;
                        };
                        written: number;
                    };
                };
            };
            /** @description invalid body */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission media.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    reconcileMediaReport: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    delete?: boolean;
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        blobsWithoutRow: string[];
                        /** @description blobs in the 5.x key layout that media-default:id-key-layout recorded; never deleted */
                        legacyKeys: string[];
                        rowsWithoutBlob: string[];
                    };
                };
            };
            /** @description invalid body */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission media.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    reconcileMediaDelete: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        blobsWithoutRow: string[];
                        /** @description blobs in the 5.x key layout that media-default:id-key-layout recorded; never deleted */
                        legacyKeys: string[];
                        rowsWithoutBlob: string[];
                    };
                };
            };
            /** @description invalid body */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission media.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    repairPublicMedia: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        _publicMedia: {
                            missing: number;
                            removed: number;
                            written: number;
                        };
                        _publicVariants: {
                            missing: number;
                            planned: number;
                            removed: number;
                            written: number;
                        };
                    };
                };
            };
            /** @description invalid body */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission media.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    stripStoredMedia: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description the next of an earlier answer: continue after this item id */
                    after?: string;
                    /** @description the most items to look at in this request; omitted means 100 */
                    limit?: number;
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        _events: {
                            pipelines: {
                                attempts: number;
                                dead: boolean;
                                error: string | null;
                                event: string;
                                pipeline: string;
                                /** @enum {string} */
                                status: "done" | "error" | "pending" | "queued";
                            }[];
                            /** @enum {string} */
                            status: "done" | "error" | "pending" | "queued";
                        };
                        /** @description items in ids whose public copy could not be written; media.syncPublic writes it. Absent when none */
                        copyFailed?: {
                            id: string;
                            message: string;
                            /**
                             * @description missing: the stored bytes are gone; unreadable: the file cannot be read to its end or is not a cleanable format; copy-write: the public copy could not be written; unknown: a store refused or the item changed meanwhile
                             * @enum {string}
                             */
                            reason: "missing" | "unreadable" | "copy-write" | "unknown";
                        }[];
                        counts: {
                            changed: number;
                            failed: number;
                            scanned: number;
                            unchanged: number;
                        };
                        /** @description the items it could not clean, with the reason; they stay as they were */
                        failed: {
                            id: string;
                            message: string;
                            /**
                             * @description missing: the stored bytes are gone; unreadable: the file cannot be read to its end or is not a cleanable format; copy-write: the public copy could not be written; unknown: a store refused or the item changed meanwhile
                             * @enum {string}
                             */
                            reason: "missing" | "unreadable" | "copy-write" | "unknown";
                        }[];
                        /** @description the items whose stored bytes, row or public copy were rewritten; a following events.emit step announces them */
                        ids: string[];
                        /** @description the id to send as after for the next page, null when the walk reached the end of the library */
                        next: string | null;
                        /** @description originals in the library that media.stripStored has not looked at yet; run it again until this is 0 */
                        pending: number;
                        /** @description the items that carry no metadata the upload strips, so nothing was written */
                        unchanged: string[];
                    };
                };
            };
            /** @description limit is not a whole number from 1 to 500, or after is not a string */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission media.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description stripImageMetadata is off */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the event could not be persisted */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    listMigrations: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        applied: {
                            appliedAt: number;
                            documents: number;
                            durationMs: number;
                            id: string;
                        }[];
                        pending: {
                            collection: string;
                            id: string;
                        }[];
                    };
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission migrations.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    applyMigrations: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    dry?: boolean;
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        changes: {
                            documents: number;
                            id: string;
                        }[];
                        /** @constant */
                        dry: true;
                    } | {
                        applied: {
                            appliedAt: number;
                            documents: number;
                            durationMs: number;
                            id: string;
                        }[];
                    };
                };
            };
            /** @description invalid body */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission migrations.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description another apply() is already running */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description a migration failed (message names the migration, document and locale) */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    listAllPages: {
        parameters: {
            query?: {
                limit?: number;
                locale?: "de" | "en";
                offset?: number;
                sort?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: {
                            /** @description origin locale per field, only with fallback */
                            _locales?: {
                                [key: string]: string;
                            };
                            /** @description public path per locale; null where the document is not reachable (site.attachPaths without ?reachable: not valid) */
                            _paths: {
                                [key: string]: string | null;
                            };
                            /** @description per locale: required localized fields present */
                            _translations?: {
                                [key: string]: boolean;
                            };
                            accent?: string | null;
                            blockAliases?: unknown | null;
                            body?: unknown | null;
                            createdAt: number;
                            id: string;
                            layout?: string | null;
                            parent?: string | null;
                            seo?: unknown | null;
                            shareImage?: string | null;
                            slug?: string | null;
                            status?: ("draft" | "finished" | "published") | null;
                            title?: string | null;
                            updatedAt: number;
                        }[];
                        total: number;
                    };
                };
            };
            /** @description invalid limit, offset, sort or locale */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission pages.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    readAnyPage: {
        parameters: {
            query?: {
                locale?: "de" | "en";
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @description origin locale per field, only with fallback */
                        _locales?: {
                            [key: string]: string;
                        };
                        /** @description public path per locale; null where the document is not reachable (site.attachPaths without ?reachable: not valid) */
                        _paths: {
                            [key: string]: string | null;
                        };
                        /** @description per locale: required localized fields present */
                        _translations?: {
                            [key: string]: boolean;
                        };
                        accent?: string | null;
                        blockAliases?: unknown | null;
                        body?: unknown | null;
                        createdAt: number;
                        id: string;
                        layout?: string | null;
                        parent?: string | null;
                        seo?: unknown | null;
                        shareImage?: string | null;
                        slug?: string | null;
                        status?: ("draft" | "finished" | "published") | null;
                        title?: string | null;
                        updatedAt: number;
                    };
                };
            };
            /** @description unknown locale */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission pages.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    pageRevisions: {
        parameters: {
            query?: {
                limit?: number;
                locale?: string;
                offset?: number;
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        head: string | null;
                        items: {
                            author: {
                                id: string | null;
                                name: string | null;
                            };
                            bytes: number;
                            collection: string;
                            createdAt: number;
                            documentId: string;
                            id: string;
                            /** @enum {string} */
                            kind: "save" | "restore";
                            label: string | null;
                            live: boolean;
                            locale: string;
                            parentId: string | null;
                            skipped: boolean;
                            status: string | null;
                        }[];
                        total: number;
                    };
                };
            };
            /** @description missing id */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission pages.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    pageRevision: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
                revisionId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        author: {
                            id: string | null;
                            name: string | null;
                        };
                        bytes: number;
                        collection: string;
                        createdAt: number;
                        documentId: string;
                        id: string;
                        /** @enum {string} */
                        kind: "save" | "restore";
                        label: string | null;
                        live: boolean;
                        locale: string;
                        parentId: string | null;
                        restore?: {
                            dropped: string[];
                            missing: string[];
                            revisionId: string;
                        };
                        skipped: boolean;
                        snapshot: Record<string, never> | null;
                        status: string | null;
                    };
                };
            };
            /** @description missing id or revisionId */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission pages.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no such revision */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    labelPageRevision: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
                revisionId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    label: string | null;
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        author: {
                            id: string | null;
                            name: string | null;
                        };
                        bytes: number;
                        collection: string;
                        createdAt: number;
                        documentId: string;
                        id: string;
                        /** @enum {string} */
                        kind: "save" | "restore";
                        label: string | null;
                        live: boolean;
                        locale: string;
                        parentId: string | null;
                        skipped: boolean;
                        status: string | null;
                    };
                };
            };
            /** @description missing id or revisionId */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission pages.write */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no such revision */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    restorePageRevision: {
        parameters: {
            query: {
                expectedUpdatedAt: number;
                locale?: string;
            };
            header?: never;
            path: {
                id: string;
                revisionId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    accent?: string | null;
                    blockAliases?: unknown | null;
                    body?: unknown | null;
                    layout?: string | null;
                    /** @enum {string} */
                    locale?: "de" | "en";
                    parent?: string | null;
                    seo?: unknown | null;
                    shareImage?: string | null;
                    slug?: string | null;
                    status?: ("draft" | "finished" | "published") | null;
                    title?: string | null;
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        _events: {
                            pipelines: {
                                attempts: number;
                                dead: boolean;
                                error: string | null;
                                event: string;
                                pipeline: string;
                                /** @enum {string} */
                                status: "done" | "error" | "pending" | "queued";
                            }[];
                            /** @enum {string} */
                            status: "done" | "error" | "pending" | "queued";
                        };
                        /** @description origin locale per field, only with fallback */
                        _locales?: {
                            [key: string]: string;
                        };
                        /** @description per locale: required localized fields present */
                        _translations?: {
                            [key: string]: boolean;
                        };
                        accent?: string | null;
                        blockAliases?: unknown | null;
                        body?: unknown | null;
                        createdAt: number;
                        id: string;
                        layout?: string | null;
                        parent?: string | null;
                        restore?: {
                            dropped: string[];
                            missing: string[];
                            revisionId: string;
                        };
                        seo?: unknown | null;
                        shareImage?: string | null;
                        slug?: string | null;
                        status?: ("draft" | "finished" | "published") | null;
                        title?: string | null;
                        updatedAt: number;
                    };
                };
            };
            /** @description the path is reserved or starts with a locale code, or the written locale is published without a slug of its own */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission pages.write */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description another document holds the path */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description a migration failed (message names the migration, document and locale) */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the store is unavailable */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    transitionPageFinish: {
        parameters: {
            query: {
                expectedUpdatedAt: number;
                locale?: string;
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    comment?: string;
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        _events: {
                            pipelines: {
                                attempts: number;
                                dead: boolean;
                                error: string | null;
                                event: string;
                                pipeline: string;
                                /** @enum {string} */
                                status: "done" | "error" | "pending" | "queued";
                            }[];
                            /** @enum {string} */
                            status: "done" | "error" | "pending" | "queued";
                        };
                        _workflow: {
                            actor: {
                                id: string | null;
                                name: string | null;
                            };
                            at: number;
                            collection: string;
                            comment: string | null;
                            documentId: string;
                            from: string;
                            id: string;
                            locale: string;
                            scheduledBy: {
                                id: string | null;
                                name: string | null;
                            } | null;
                            to: string;
                            transition: string;
                        };
                    };
                };
            };
            /** @description the path is reserved or starts with a locale code, or the written locale is published without a slug of its own */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission pages.write */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no such document */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description another document holds the path */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the store is unavailable */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    transitionPagePublish: {
        parameters: {
            query: {
                expectedUpdatedAt: number;
                locale?: string;
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    comment?: string;
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        _events: {
                            pipelines: {
                                attempts: number;
                                dead: boolean;
                                error: string | null;
                                event: string;
                                pipeline: string;
                                /** @enum {string} */
                                status: "done" | "error" | "pending" | "queued";
                            }[];
                            /** @enum {string} */
                            status: "done" | "error" | "pending" | "queued";
                        };
                        _workflow: {
                            actor: {
                                id: string | null;
                                name: string | null;
                            };
                            at: number;
                            collection: string;
                            comment: string | null;
                            documentId: string;
                            from: string;
                            id: string;
                            locale: string;
                            scheduledBy: {
                                id: string | null;
                                name: string | null;
                            } | null;
                            to: string;
                            transition: string;
                        };
                    };
                };
            };
            /** @description the path is reserved or starts with a locale code, or the written locale is published without a slug of its own */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission pages.publish */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no such document */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description another document holds the path */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the store is unavailable */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    scheduleTransitionPagePublish: {
        parameters: {
            query?: {
                locale?: string;
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description when the transition runs, in milliseconds since the epoch */
                    at: number;
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        at: number;
                        blocked: {
                            code: string;
                            details?: Record<string, never>;
                        } | null;
                        by: {
                            id: string | null;
                            name: string | null;
                        };
                        collection: string;
                        createdAt: number;
                        documentId: string;
                        id: string;
                        locale: string;
                        /** @enum {string} */
                        state: "pending" | "missed";
                        transition: string;
                    };
                };
            };
            /** @description missing id, or a time not in the future */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission pages.publish */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no such document or locale */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the transition does not start from the state the document will be in */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    unscheduleTransitionPagePublish: {
        parameters: {
            query?: {
                locale?: string;
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        removed: boolean;
                    };
                };
            };
            /** @description missing id */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission pages.publish */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    transitionPageReopen: {
        parameters: {
            query: {
                expectedUpdatedAt: number;
                locale?: string;
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    comment?: string;
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        _events: {
                            pipelines: {
                                attempts: number;
                                dead: boolean;
                                error: string | null;
                                event: string;
                                pipeline: string;
                                /** @enum {string} */
                                status: "done" | "error" | "pending" | "queued";
                            }[];
                            /** @enum {string} */
                            status: "done" | "error" | "pending" | "queued";
                        };
                        _workflow: {
                            actor: {
                                id: string | null;
                                name: string | null;
                            };
                            at: number;
                            collection: string;
                            comment: string | null;
                            documentId: string;
                            from: string;
                            id: string;
                            locale: string;
                            scheduledBy: {
                                id: string | null;
                                name: string | null;
                            } | null;
                            to: string;
                            transition: string;
                        };
                    };
                };
            };
            /** @description the path is reserved or starts with a locale code, or the written locale is published without a slug of its own */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission pages.write */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no such document */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description another document holds the path */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the store is unavailable */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    transitionPageUnpublish: {
        parameters: {
            query: {
                expectedUpdatedAt: number;
                locale?: string;
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    comment?: string;
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        _events: {
                            pipelines: {
                                attempts: number;
                                dead: boolean;
                                error: string | null;
                                event: string;
                                pipeline: string;
                                /** @enum {string} */
                                status: "done" | "error" | "pending" | "queued";
                            }[];
                            /** @enum {string} */
                            status: "done" | "error" | "pending" | "queued";
                        };
                        _workflow: {
                            actor: {
                                id: string | null;
                                name: string | null;
                            };
                            at: number;
                            collection: string;
                            comment: string | null;
                            documentId: string;
                            from: string;
                            id: string;
                            locale: string;
                            scheduledBy: {
                                id: string | null;
                                name: string | null;
                            } | null;
                            to: string;
                            transition: string;
                        };
                    };
                };
            };
            /** @description the path is reserved or starts with a locale code, or the written locale is published without a slug of its own */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission pages.publish */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no such document */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description another document holds the path */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the store is unavailable */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    scheduleTransitionPageUnpublish: {
        parameters: {
            query?: {
                locale?: string;
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description when the transition runs, in milliseconds since the epoch */
                    at: number;
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        at: number;
                        blocked: {
                            code: string;
                            details?: Record<string, never>;
                        } | null;
                        by: {
                            id: string | null;
                            name: string | null;
                        };
                        collection: string;
                        createdAt: number;
                        documentId: string;
                        id: string;
                        locale: string;
                        /** @enum {string} */
                        state: "pending" | "missed";
                        transition: string;
                    };
                };
            };
            /** @description missing id, or a time not in the future */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission pages.publish */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no such document or locale */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the transition does not start from the state the document will be in */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    unscheduleTransitionPageUnpublish: {
        parameters: {
            query?: {
                locale?: string;
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        removed: boolean;
                    };
                };
            };
            /** @description missing id */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission pages.publish */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    pageWorkflow: {
        parameters: {
            query?: {
                locale?: string;
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        collection: string;
                        documentId: string;
                        locale: string;
                        options: {
                            blocked: {
                                code: string;
                                details?: Record<string, never>;
                            } | null;
                            to: string;
                            transition: string;
                        }[];
                        schedules: {
                            at: number;
                            blocked: {
                                code: string;
                                details?: Record<string, never>;
                            } | null;
                            by: {
                                id: string | null;
                                name: string | null;
                            };
                            collection: string;
                            createdAt: number;
                            documentId: string;
                            id: string;
                            locale: string;
                            /** @enum {string} */
                            state: "pending" | "missed";
                            transition: string;
                        }[];
                        state: string | null;
                    };
                };
            };
            /** @description missing id */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission pages.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no such document or locale */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    pageWorkflowHistory: {
        parameters: {
            query?: {
                limit?: number;
                locale?: string;
                offset?: number;
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: {
                            actor: {
                                id: string | null;
                                name: string | null;
                            };
                            at: number;
                            collection: string;
                            comment: string | null;
                            documentId: string;
                            from: string;
                            id: string;
                            locale: string;
                            scheduledBy: {
                                id: string | null;
                                name: string | null;
                            } | null;
                            to: string;
                            transition: string;
                        }[];
                        total: number;
                    };
                };
            };
            /** @description missing id */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission pages.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    previewPagePath: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    id?: string;
                    locale?: string;
                    parent?: string | null;
                    slug: string;
                } & {
                    [key: string]: unknown;
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        conflict: {
                            id: string;
                            label: string;
                            locale: string;
                            path: string;
                            type: string;
                        } | null;
                        exposesParentSlug: {
                            id: string;
                            label: string;
                            type: string;
                        } | null;
                        path: string;
                        reachable: boolean;
                        reason: string | null;
                        reasonDetail?: {
                            /** @enum {string} */
                            code: "taken" | "reserved" | "locale" | "parentWithoutSlug" | "parentMissing";
                            reservedPath?: string;
                            segment?: string;
                        } | null;
                        shadows: {
                            id: string;
                            label: string;
                            path: string;
                            type: string;
                        }[];
                    };
                };
            };
            /** @description slug is missing */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission pages.write */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the store is unavailable */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    listPagesTrash: {
        parameters: {
            query?: {
                limit?: number;
                offset?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: {
                            deletedAt: number;
                            deletedBy: {
                                id: string | null;
                                name: string | null;
                            };
                            documentId: string;
                            /** @description deletedAt plus trashRetentionDays; from then on content.selectExpiredTrash selects the entry */
                            expiresAt: number;
                            /** @description the plain fields (text, slug, enum, number, boolean, date, ref) at the time of deletion; json and richtext are left out */
                            fields: Record<string, never>;
                            id: string;
                            /**
                             * @description `document` for a deleted document, `translation` for a translation removed from a stored document
                             * @enum {string}
                             */
                            kind: "document" | "translation";
                            locale: string | null;
                            /** @description the entries of the other locales of a deleted document, which a purge takes along */
                            translations: {
                                id: string;
                                locale: string | null;
                            }[];
                            type: string;
                        }[];
                        /** @description whether the entries record who deleted them (trashRecordsActor); without it every deletedBy is empty */
                        recordsActor: boolean;
                        total: number;
                    };
                };
            };
            /** @description invalid limit or offset */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission pages.write */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    restorePageFromTrash: {
        parameters: {
            query?: {
                confirmed?: boolean;
                locale?: string;
            };
            header?: never;
            path: {
                entry: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    accent?: string | null;
                    blockAliases?: unknown | null;
                    body?: unknown | null;
                    layout?: string | null;
                    /** @enum {string} */
                    locale?: "de" | "en";
                    parent?: string | null;
                    seo?: unknown | null;
                    shareImage?: string | null;
                    slug: string;
                    /** @enum {string} */
                    status: "draft" | "finished" | "published";
                    title: string;
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        _events: {
                            pipelines: {
                                attempts: number;
                                dead: boolean;
                                error: string | null;
                                event: string;
                                pipeline: string;
                                /** @enum {string} */
                                status: "done" | "error" | "pending" | "queued";
                            }[];
                            /** @enum {string} */
                            status: "done" | "error" | "pending" | "queued";
                        };
                        /** @description origin locale per field, only with fallback */
                        _locales?: {
                            [key: string]: string;
                        };
                        /** @description per locale: required localized fields present */
                        _translations?: {
                            [key: string]: boolean;
                        };
                        accent?: string | null;
                        blockAliases?: unknown | null;
                        body?: unknown | null;
                        createdAt: number;
                        id: string;
                        layout?: string | null;
                        parent?: string | null;
                        seo?: unknown | null;
                        shareImage?: string | null;
                        slug?: string | null;
                        status?: ("draft" | "finished" | "published") | null;
                        title?: string | null;
                        updatedAt: number;
                    };
                };
            };
            /** @description the path is reserved or starts with a locale code, or the written locale is published without a slug of its own */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission pages.write */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no such entry */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description another document holds the path */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the store is unavailable */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    restorePageTranslationFromTrash: {
        parameters: {
            query: {
                confirmed?: boolean;
                expectedUpdatedAt: number;
                locale?: string;
            };
            header?: never;
            path: {
                entry: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    accent?: string | null;
                    blockAliases?: unknown | null;
                    body?: unknown | null;
                    layout?: string | null;
                    /** @enum {string} */
                    locale?: "de" | "en";
                    parent?: string | null;
                    seo?: unknown | null;
                    shareImage?: string | null;
                    slug?: string | null;
                    status?: ("draft" | "finished" | "published") | null;
                    title?: string | null;
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        _events: {
                            pipelines: {
                                attempts: number;
                                dead: boolean;
                                error: string | null;
                                event: string;
                                pipeline: string;
                                /** @enum {string} */
                                status: "done" | "error" | "pending" | "queued";
                            }[];
                            /** @enum {string} */
                            status: "done" | "error" | "pending" | "queued";
                        };
                        /** @description origin locale per field, only with fallback */
                        _locales?: {
                            [key: string]: string;
                        };
                        /** @description per locale: required localized fields present */
                        _translations?: {
                            [key: string]: boolean;
                        };
                        accent?: string | null;
                        blockAliases?: unknown | null;
                        body?: unknown | null;
                        createdAt: number;
                        id: string;
                        layout?: string | null;
                        parent?: string | null;
                        seo?: unknown | null;
                        shareImage?: string | null;
                        slug?: string | null;
                        status?: ("draft" | "finished" | "published") | null;
                        title?: string | null;
                        updatedAt: number;
                    };
                };
            };
            /** @description the path is reserved or starts with a locale code, or the written locale is published without a slug of its own */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission pages.write */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no such entry */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description another document holds the path */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the store is unavailable */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    emptyPagesTrash: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        ids: string[];
                        skipped: {
                            id: string;
                            reason: string;
                        }[];
                    };
                };
            };
            /** @description no selection before it */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission pages.delete */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    purgePagesTrash: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    ids: string[];
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        ids: string[];
                        skipped: {
                            id: string;
                            reason: string;
                        }[];
                    };
                };
            };
            /** @description no selection before it */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission pages.delete */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    pageTree: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        id: string;
                        label: string;
                        /** @description per locale: whether the document passes its route's liveWhen there */
                        live: {
                            [key: string]: boolean;
                        };
                        parent: string | null;
                        /** @description public path per locale; null where the document is not reachable (site.attachPaths without ?reachable: not valid) */
                        paths: {
                            [key: string]: string | null;
                        };
                    }[];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission pages.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the store is unavailable */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    rebuildPaths: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        conflicts: {
                            locale: string;
                            losers: Record<string, never>[];
                            message?: string;
                            path: string;
                            /** @enum {string} */
                            reason: "taken" | "reserved" | "locale";
                            reservedPath?: string;
                            segment?: string;
                            winner: Record<string, never> | null;
                        }[];
                        indexed: number;
                    };
                };
            };
            /** @description invalid body */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission system.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the store is unavailable */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    publishAllBlog: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        marked: number;
                    };
                };
            };
            /** @description invalid body */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission blog.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description with dependencies.render "events": the export request could not be queued */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    publishAllPages: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        marked: number;
                        redirects: {
                            rules: number;
                            skipped: string[];
                            skippedRules: {
                                /** @enum {string} */
                                field?: "from" | "to" | "status";
                                path?: string;
                                /** @enum {string} */
                                reason: "blank" | "too-long" | "scheme-or-host" | "query-or-fragment" | "control-characters" | "backslash" | "dot-segments" | "adjacent-double-wildcards" | "too-many-wildcards" | "reserved-path" | "protocol-relative" | "unsupported-scheme" | "invalid-url" | "embedded-credentials" | "placeholder-in-host" | "placeholder-out-of-range" | "placeholder-syntax" | "automatic-redirect-loop" | "redirect-loop" | "invalid-status" | "not-a-list" | "too-many-rules" | "too-complex";
                                row: number;
                            }[];
                        };
                    };
                };
            };
            /** @description invalid body */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission pages.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description with dependencies.render "events": the export request could not be queued */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    retryStalePages: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        retried: number;
                    };
                };
            };
            /** @description invalid body */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission pages.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description with dependencies.render "events": the export request could not be queued */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    blogPublishStatus: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        dependencies: number | null;
                        docId: string;
                        error?: string | null;
                        locale: string;
                        path?: string | null;
                        publishedAt?: number | null;
                        sourceUpdatedAt: number | null;
                        stale: boolean;
                        staleError: string | null;
                        staleFailed: boolean;
                        staleSince: number | null;
                        /** @enum {string} */
                        state: "live" | "error" | "draft" | "withheld";
                        type: string;
                        updatedAt: number;
                        withheld: {
                            filesKept: boolean;
                            /** @enum {string} */
                            reason: "redirected";
                            target: string;
                        } | {
                            filesKept: boolean;
                            /** @enum {string} */
                            reason: "gone";
                        } | null;
                    }[];
                };
            };
            /** @description missing id */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission blog.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    pagesStaleStatus: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        abandoned: number;
                        exports: {
                            indexes: {
                                at: number;
                                entries: number;
                                error: string | null;
                                skipped: boolean;
                            } | null;
                            llmsFull: {
                                at: number;
                                entries: number;
                                error: string | null;
                                skipped: boolean;
                            } | null;
                            search: {
                                at: number;
                                entries: number;
                                error: string | null;
                                skipped: boolean;
                            } | null;
                        };
                        failed: number;
                        oldestStaleAt: number | null;
                        orphans: {
                            at: number;
                            count: number;
                            paths: string[];
                        } | null;
                        rendering: number;
                        stale: number;
                        undelivered: {
                            at: number;
                            outputs: {
                                count: number;
                                locale: string;
                                type: string;
                            }[];
                        } | null;
                        unknown: number;
                        withheld: {
                            gone: number;
                            outputs: ({
                                docId: string;
                                filesKept: boolean;
                                locale: string;
                                path: string;
                                /** @enum {string} */
                                reason: "redirected";
                                target: string;
                                type: string;
                            } | {
                                docId: string;
                                filesKept: boolean;
                                locale: string;
                                path: string;
                                /** @enum {string} */
                                reason: "gone";
                                type: string;
                            })[];
                            redirected: number;
                            /** @enum {string} */
                            redirectedFiles: "keep" | "remove";
                        };
                    };
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission pages.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    pagePublishStatus: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        dependencies: number | null;
                        docId: string;
                        error?: string | null;
                        locale: string;
                        path?: string | null;
                        publishedAt?: number | null;
                        sourceUpdatedAt: number | null;
                        stale: boolean;
                        staleError: string | null;
                        staleFailed: boolean;
                        staleSince: number | null;
                        /** @enum {string} */
                        state: "live" | "error" | "draft" | "withheld";
                        type: string;
                        updatedAt: number;
                        withheld: {
                            filesKept: boolean;
                            /** @enum {string} */
                            reason: "redirected";
                            target: string;
                        } | {
                            filesKept: boolean;
                            /** @enum {string} */
                            reason: "gone";
                        } | null;
                    }[];
                };
            };
            /** @description missing id */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission pages.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    listAutoRedirects: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        docId: string;
                        from: string;
                        locale: string;
                        seq: number;
                        to: string;
                        type: string;
                    }[];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission redirects.read */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    removeAutoRedirect: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description rest of the path, may contain slashes */
                path: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        _events: {
                            pipelines: {
                                attempts: number;
                                dead: boolean;
                                error: string | null;
                                event: string;
                                pipeline: string;
                                /** @enum {string} */
                                status: "done" | "error" | "pending" | "queued";
                            }[];
                            /** @enum {string} */
                            status: "done" | "error" | "pending" | "queued";
                        };
                        redirects: {
                            rules: number;
                            skipped: string[];
                            skippedRules: {
                                /** @enum {string} */
                                field?: "from" | "to" | "status";
                                path?: string;
                                /** @enum {string} */
                                reason: "blank" | "too-long" | "scheme-or-host" | "query-or-fragment" | "control-characters" | "backslash" | "dot-segments" | "adjacent-double-wildcards" | "too-many-wildcards" | "reserved-path" | "protocol-relative" | "unsupported-scheme" | "invalid-url" | "embedded-credentials" | "placeholder-in-host" | "placeholder-out-of-range" | "placeholder-syntax" | "automatic-redirect-loop" | "redirect-loop" | "invalid-status" | "not-a-list" | "too-many-rules" | "too-complex";
                                row: number;
                            }[];
                        };
                    };
                };
            };
            /** @description missing path */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission redirects.write */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no automatic redirect at that path */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the event could not be persisted */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    matchRedirects: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    paths: string[];
                    rules?: {
                        from?: string;
                        status?: string | number;
                        to?: string;
                    }[];
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        matches: {
                            path: string;
                            rule: {
                                from: string;
                                row: number;
                                /** @enum {integer} */
                                status: 301 | 302 | 307 | 308;
                                to: string;
                            } | null;
                        }[];
                        skippedRules: {
                            /** @enum {string} */
                            field?: "from" | "to" | "status";
                            path?: string;
                            /** @enum {string} */
                            reason: "blank" | "too-long" | "scheme-or-host" | "query-or-fragment" | "control-characters" | "backslash" | "dot-segments" | "adjacent-double-wildcards" | "too-many-wildcards" | "reserved-path" | "protocol-relative" | "unsupported-scheme" | "invalid-url" | "embedded-credentials" | "placeholder-in-host" | "placeholder-out-of-range" | "placeholder-syntax" | "automatic-redirect-loop" | "redirect-loop" | "invalid-status" | "not-a-list" | "too-many-rules" | "too-complex";
                            row: number;
                        }[];
                    };
                };
            };
            /** @description payload.paths is missing, not a list of strings or longer than 1000; the rules in the payload are not a list */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission redirects.read */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    brokenReferences: {
        parameters: {
            query?: {
                target?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        broken: boolean;
                        checkedAt: number | null;
                        field: string;
                        fromId: string;
                        fromType: string;
                        locale: string;
                        toId: string;
                        toTarget: string;
                        /** @enum {string} */
                        via: "field" | "body";
                    }[];
                };
            };
            /** @description unknown target */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission pages.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    rebuildReferences: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        documents: number;
                        entries: number;
                    };
                };
            };
            /** @description invalid body */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission pages.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    blogReferrersMany: {
        parameters: {
            query?: {
                ids?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        referrers: {
                            [key: string]: {
                                fields: string[];
                                id: string;
                                /** @description The locales under which the document references the target; empty when a reference sits in a field that is not localized, so the use holds in every language */
                                locales: string[];
                                type: string;
                                /** @enum {string} */
                                via: "field" | "body";
                            }[];
                        };
                        refusals: {
                            [key: string]: {
                                /** @description the mounted collection; present for a mount only */
                                collection?: string;
                                /** @description how many documents of this type the refusal stands for */
                                count?: number;
                                /** @description the id of the blocking document; absent for a mount and for a refusal that stands for several documents */
                                id?: string;
                                /** @description a sample of them, the first in the order of their paths */
                                ids?: string[];
                                /** @description the locale concerned, for the delete of a translation */
                                locale?: string;
                                /** @description why the delete is refused: "reference" (a document refers to the entry), "child" (a page below it), "mount" (a collection mounted on it), "lastTranslation", "live", "publishedBelowLosePath", "ownSlugMissing", "translationIncomplete", "parentMissing", "cycle" and the other parent reasons, "taken", "reserved", "locale" (for a translation), or a reason of another step */
                                reason: string;
                                /** @description the step of the delete pipeline that refuses */
                                step: string;
                                /** @description the type of the blocking document; for a mount, the single type that stores the assignment */
                                type: string;
                            }[];
                        };
                    };
                };
            };
            /** @description missing ids or more than 200 ids */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission blog.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the store is unavailable */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    blogReferrers: {
        parameters: {
            query?: {
                locale?: string;
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        referrers: {
                            fields: string[];
                            id: string;
                            /** @description The locales under which the document references the target; empty when a reference sits in a field that is not localized, so the use holds in every language */
                            locales: string[];
                            type: string;
                            /** @enum {string} */
                            via: "field" | "body";
                        }[];
                        refusals: {
                            /** @description the mounted collection; present for a mount only */
                            collection?: string;
                            /** @description how many documents of this type the refusal stands for */
                            count?: number;
                            /** @description the id of the blocking document; absent for a mount and for a refusal that stands for several documents */
                            id?: string;
                            /** @description a sample of them, the first in the order of their paths */
                            ids?: string[];
                            /** @description the locale concerned, for the delete of a translation */
                            locale?: string;
                            /** @description why the delete is refused: "reference" (a document refers to the entry), "child" (a page below it), "mount" (a collection mounted on it), "lastTranslation", "live", "publishedBelowLosePath", "ownSlugMissing", "translationIncomplete", "parentMissing", "cycle" and the other parent reasons, "taken", "reserved", "locale" (for a translation), or a reason of another step */
                            reason: string;
                            /** @description the step of the delete pipeline that refuses */
                            step: string;
                            /** @description the type of the blocking document; for a mount, the single type that stores the assignment */
                            type: string;
                        }[];
                        /** @description what the delete of this translation is refused for; absent means unknown */
                        translation?: {
                            locale: string;
                            refusals: {
                                /** @description the mounted collection; present for a mount only */
                                collection?: string;
                                /** @description how many documents of this type the refusal stands for */
                                count?: number;
                                /** @description the id of the blocking document; absent for a mount and for a refusal that stands for several documents */
                                id?: string;
                                /** @description a sample of them, the first in the order of their paths */
                                ids?: string[];
                                /** @description the locale concerned, for the delete of a translation */
                                locale?: string;
                                /** @description why the delete is refused: "reference" (a document refers to the entry), "child" (a page below it), "mount" (a collection mounted on it), "lastTranslation", "live", "publishedBelowLosePath", "ownSlugMissing", "translationIncomplete", "parentMissing", "cycle" and the other parent reasons, "taken", "reserved", "locale" (for a translation), or a reason of another step */
                                reason: string;
                                /** @description the step of the delete pipeline that refuses */
                                step: string;
                                /** @description the type of the blocking document; for a mount, the single type that stores the assignment */
                                type: string;
                            }[];
                        };
                    };
                };
            };
            /** @description unknown locale */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission blog.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the store is unavailable */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    mediaReferrersMany: {
        parameters: {
            query?: {
                ids?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        referrers: {
                            [key: string]: {
                                fields: string[];
                                id: string;
                                /** @description The locales under which the document references the target; empty when a reference sits in a field that is not localized, so the use holds in every language */
                                locales: string[];
                                type: string;
                                /** @enum {string} */
                                via: "field" | "body";
                            }[];
                        };
                        refusals: {
                            [key: string]: {
                                /** @description the mounted collection; present for a mount only */
                                collection?: string;
                                /** @description how many documents of this type the refusal stands for */
                                count?: number;
                                /** @description the id of the blocking document; absent for a mount and for a refusal that stands for several documents */
                                id?: string;
                                /** @description a sample of them, the first in the order of their paths */
                                ids?: string[];
                                /** @description the locale concerned, for the delete of a translation */
                                locale?: string;
                                /** @description why the delete is refused: "reference" (a document refers to the entry), "child" (a page below it), "mount" (a collection mounted on it), "lastTranslation", "live", "publishedBelowLosePath", "ownSlugMissing", "translationIncomplete", "parentMissing", "cycle" and the other parent reasons, "taken", "reserved", "locale" (for a translation), or a reason of another step */
                                reason: string;
                                /** @description the step of the delete pipeline that refuses */
                                step: string;
                                /** @description the type of the blocking document; for a mount, the single type that stores the assignment */
                                type: string;
                            }[];
                        };
                    };
                };
            };
            /** @description missing ids or more than 200 ids */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission pages.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    mediaReferrers: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        referrers: {
                            fields: string[];
                            id: string;
                            /** @description The locales under which the document references the target; empty when a reference sits in a field that is not localized, so the use holds in every language */
                            locales: string[];
                            type: string;
                            /** @enum {string} */
                            via: "field" | "body";
                        }[];
                        refusals: {
                            /** @description the mounted collection; present for a mount only */
                            collection?: string;
                            /** @description how many documents of this type the refusal stands for */
                            count?: number;
                            /** @description the id of the blocking document; absent for a mount and for a refusal that stands for several documents */
                            id?: string;
                            /** @description a sample of them, the first in the order of their paths */
                            ids?: string[];
                            /** @description the locale concerned, for the delete of a translation */
                            locale?: string;
                            /** @description why the delete is refused: "reference" (a document refers to the entry), "child" (a page below it), "mount" (a collection mounted on it), "lastTranslation", "live", "publishedBelowLosePath", "ownSlugMissing", "translationIncomplete", "parentMissing", "cycle" and the other parent reasons, "taken", "reserved", "locale" (for a translation), or a reason of another step */
                            reason: string;
                            /** @description the step of the delete pipeline that refuses */
                            step: string;
                            /** @description the type of the blocking document; for a mount, the single type that stores the assignment */
                            type: string;
                        }[];
                    };
                };
            };
            /** @description missing id */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission pages.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    pageReferrersMany: {
        parameters: {
            query?: {
                ids?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        referrers: {
                            [key: string]: {
                                fields: string[];
                                id: string;
                                /** @description The locales under which the document references the target; empty when a reference sits in a field that is not localized, so the use holds in every language */
                                locales: string[];
                                type: string;
                                /** @enum {string} */
                                via: "field" | "body";
                            }[];
                        };
                        refusals: {
                            [key: string]: {
                                /** @description the mounted collection; present for a mount only */
                                collection?: string;
                                /** @description how many documents of this type the refusal stands for */
                                count?: number;
                                /** @description the id of the blocking document; absent for a mount and for a refusal that stands for several documents */
                                id?: string;
                                /** @description a sample of them, the first in the order of their paths */
                                ids?: string[];
                                /** @description the locale concerned, for the delete of a translation */
                                locale?: string;
                                /** @description why the delete is refused: "reference" (a document refers to the entry), "child" (a page below it), "mount" (a collection mounted on it), "lastTranslation", "live", "publishedBelowLosePath", "ownSlugMissing", "translationIncomplete", "parentMissing", "cycle" and the other parent reasons, "taken", "reserved", "locale" (for a translation), or a reason of another step */
                                reason: string;
                                /** @description the step of the delete pipeline that refuses */
                                step: string;
                                /** @description the type of the blocking document; for a mount, the single type that stores the assignment */
                                type: string;
                            }[];
                        };
                    };
                };
            };
            /** @description missing ids or more than 200 ids */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission pages.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the store is unavailable */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    pageReferrers: {
        parameters: {
            query?: {
                locale?: string;
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        referrers: {
                            fields: string[];
                            id: string;
                            /** @description The locales under which the document references the target; empty when a reference sits in a field that is not localized, so the use holds in every language */
                            locales: string[];
                            type: string;
                            /** @enum {string} */
                            via: "field" | "body";
                        }[];
                        refusals: {
                            /** @description the mounted collection; present for a mount only */
                            collection?: string;
                            /** @description how many documents of this type the refusal stands for */
                            count?: number;
                            /** @description the id of the blocking document; absent for a mount and for a refusal that stands for several documents */
                            id?: string;
                            /** @description a sample of them, the first in the order of their paths */
                            ids?: string[];
                            /** @description the locale concerned, for the delete of a translation */
                            locale?: string;
                            /** @description why the delete is refused: "reference" (a document refers to the entry), "child" (a page below it), "mount" (a collection mounted on it), "lastTranslation", "live", "publishedBelowLosePath", "ownSlugMissing", "translationIncomplete", "parentMissing", "cycle" and the other parent reasons, "taken", "reserved", "locale" (for a translation), or a reason of another step */
                            reason: string;
                            /** @description the step of the delete pipeline that refuses */
                            step: string;
                            /** @description the type of the blocking document; for a mount, the single type that stores the assignment */
                            type: string;
                        }[];
                        /** @description what the delete of this translation is refused for; absent means unknown */
                        translation?: {
                            locale: string;
                            refusals: {
                                /** @description the mounted collection; present for a mount only */
                                collection?: string;
                                /** @description how many documents of this type the refusal stands for */
                                count?: number;
                                /** @description the id of the blocking document; absent for a mount and for a refusal that stands for several documents */
                                id?: string;
                                /** @description a sample of them, the first in the order of their paths */
                                ids?: string[];
                                /** @description the locale concerned, for the delete of a translation */
                                locale?: string;
                                /** @description why the delete is refused: "reference" (a document refers to the entry), "child" (a page below it), "mount" (a collection mounted on it), "lastTranslation", "live", "publishedBelowLosePath", "ownSlugMissing", "translationIncomplete", "parentMissing", "cycle" and the other parent reasons, "taken", "reserved", "locale" (for a translation), or a reason of another step */
                                reason: string;
                                /** @description the step of the delete pipeline that refuses */
                                step: string;
                                /** @description the type of the blocking document; for a mount, the single type that stores the assignment */
                                type: string;
                            }[];
                        };
                    };
                };
            };
            /** @description unknown locale */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission pages.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the store is unavailable */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    replicationPoints: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        at: number;
                        generation: string;
                        key: string;
                        /** @enum {string} */
                        kind: "snapshot" | "wal";
                    }[];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission system.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    replicationRestore: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description milliseconds or ISO-8601; default latest */
                    at?: number | string;
                    generation?: string;
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        at: number;
                        file: string;
                        generation: string;
                        /** @enum {boolean} */
                        restartRequired: true;
                    };
                };
            };
            /** @description invalid "at" value */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the last password check is older than the window (`REAUTH_REQUIRED`) */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no snapshot before the requested point */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description a snapshot or segment has no checksum, does not match it or, with signingKey, carries no valid signature */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    replicationSnapshot: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        bytes: number;
                        generation: string;
                    };
                };
            };
            /** @description invalid body */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission system.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    replicationStatus: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        generation: string | null;
                        lastCheckpointAt: number | null;
                        lastSnapshotAt: number | null;
                        lastSyncAt: number | null;
                        lineage: number;
                        note: string | null;
                        notes: {
                            /** @enum {string} */
                            code: "wal-lost" | "earlier-loss" | "files-check-failed" | "restore-prepared" | "replica-unused" | "restore-superseded" | "restore-applied" | "restore-rejected" | "empty-start" | "sync-behind" | "other-writer" | "database-size" | "lock-check-failed" | "lock-lost";
                            text: string;
                        }[];
                        pendingRestore: string | null;
                        /** @description WAL segments written or queued since the last snapshot */
                        segmentsSinceSnapshot: number;
                        shippedFrames: number;
                        walBytes: number;
                    };
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission system.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    rerenderBlog: {
        parameters: {
            query?: {
                locale?: "de" | "en";
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    [key: string]: unknown;
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        _delivery: {
                            dependencies: number | null;
                            docId: string;
                            error?: string | null;
                            locale: string;
                            path?: string | null;
                            publishedAt?: number | null;
                            sourceUpdatedAt: number | null;
                            stale: boolean;
                            staleError: string | null;
                            staleFailed: boolean;
                            staleSince: number | null;
                            /** @enum {string} */
                            state: "live" | "error" | "draft" | "withheld";
                            type: string;
                            updatedAt: number;
                            withheld: {
                                filesKept: boolean;
                                /** @enum {string} */
                                reason: "redirected";
                                target: string;
                            } | {
                                filesKept: boolean;
                                /** @enum {string} */
                                reason: "gone";
                            } | null;
                        }[];
                        /** @description origin locale per field, only with fallback */
                        _locales?: {
                            [key: string]: string;
                        };
                        /** @description per locale: required localized fields present */
                        _translations?: {
                            [key: string]: boolean;
                        };
                        blockAliases?: unknown | null;
                        body?: unknown | null;
                        createdAt: number;
                        days?: unknown | null;
                        doors?: string | null;
                        hours?: unknown | null;
                        id: string;
                        period?: unknown | null;
                        seo?: unknown | null;
                        slug?: string | null;
                        starts?: number | null;
                        status?: ("draft" | "finished" | "published") | null;
                        title?: string | null;
                        updatedAt: number;
                        zone?: string | null;
                    };
                };
            };
            /** @description no document id in the result or the event payload */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission blog.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description with dependencies.render "events": the export request could not be queued */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    rerenderPage: {
        parameters: {
            query?: {
                locale?: "de" | "en";
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    [key: string]: unknown;
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        _delivery: {
                            dependencies: number | null;
                            docId: string;
                            error?: string | null;
                            locale: string;
                            path?: string | null;
                            publishedAt?: number | null;
                            sourceUpdatedAt: number | null;
                            stale: boolean;
                            staleError: string | null;
                            staleFailed: boolean;
                            staleSince: number | null;
                            /** @enum {string} */
                            state: "live" | "error" | "draft" | "withheld";
                            type: string;
                            updatedAt: number;
                            withheld: {
                                filesKept: boolean;
                                /** @enum {string} */
                                reason: "redirected";
                                target: string;
                            } | {
                                filesKept: boolean;
                                /** @enum {string} */
                                reason: "gone";
                            } | null;
                        }[];
                        /** @description origin locale per field, only with fallback */
                        _locales?: {
                            [key: string]: string;
                        };
                        /** @description per locale: required localized fields present */
                        _translations?: {
                            [key: string]: boolean;
                        };
                        accent?: string | null;
                        blockAliases?: unknown | null;
                        body?: unknown | null;
                        createdAt: number;
                        id: string;
                        layout?: string | null;
                        parent?: string | null;
                        seo?: unknown | null;
                        shareImage?: string | null;
                        slug?: string | null;
                        status?: ("draft" | "finished" | "published") | null;
                        title?: string | null;
                        updatedAt: number;
                    };
                };
            };
            /** @description no document id in the result or the event payload */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission pages.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description with dependencies.render "events": the export request could not be queued */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    startTransferExport: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    content?: string[];
                    locales?: string[];
                    media?: boolean;
                    omitHiddenBlocks?: boolean;
                    users?: boolean;
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        _events: {
                            pipelines: {
                                attempts: number;
                                dead: boolean;
                                error: string | null;
                                event: string;
                                pipeline: string;
                                /** @enum {string} */
                                status: "done" | "error" | "pending" | "queued";
                            }[];
                            /** @enum {string} */
                            status: "done" | "error" | "pending" | "queued";
                        };
                        /** @description In phase checked: how many entries the check pass found conflicting, changed or invalid; null in every other phase and for an export */
                        blocking: number | null;
                        /** @description After the check pass of an import: how many entries an import without includeBroken skips with reason broken-reference (links or media ids that point at nothing), whatever the conflictMode, in total and per area of summary; null before it and for an export */
                        broken: {
                            areas: {
                                [key: string]: number;
                            };
                            total: number;
                        } | null;
                        /** @enum {string|null} */
                        conflictMode: "skip" | "overwrite" | "stop" | null;
                        counts: {
                            content: {
                                [key: string]: number;
                            };
                            framing: number;
                            media: number;
                            users: number;
                        } | null;
                        createdAt: number;
                        expiresAt: number;
                        failure: {
                            limit?: string;
                            line?: number;
                            member?: string;
                            message: string;
                            reason: string;
                        } | null;
                        finishedAt: number | null;
                        hiddenBlocks: {
                            [key: string]: number;
                        } | null;
                        id: string;
                        includeBroken: boolean;
                        /** @enum {string} */
                        kind: "import" | "export";
                        manifest: Record<string, never> | null;
                        /** @enum {string|null} */
                        mode: "migration" | "import" | null;
                        notChecked: {
                            pipeline: string;
                            step: string;
                        }[];
                        omitHiddenBlocks: boolean;
                        /** @description Per collection, the block fields omitHiddenBlocks applies to, resolved as the server's refusal resolves them: for an import once staged, the json fields of the file's collections that their export routes name in blockFields (transfer.check refuses omitHiddenBlocks while it is empty); for an export, the blockFields of its chosen collections, resolved when it started; null before an import is staged */
                        omittableBlockFields: {
                            [key: string]: string[];
                        } | null;
                        /** @description After the check pass of an import: how many entries an import with conflictMode overwrite writes over stored ones, under each choice of includeBroken and removeHiddenBlocks (neither, includeBroken alone, removeHiddenBlocks alone, both), in total and per area of summary */
                        overwrite: {
                            areas: {
                                [key: string]: {
                                    both: number;
                                    includeBroken: number;
                                    neither: number;
                                    removeHiddenBlocks: number;
                                };
                            };
                            total: {
                                both: number;
                                includeBroken: number;
                                neither: number;
                                removeHiddenBlocks: number;
                            };
                        } | null;
                        parts: number;
                        /** @enum {string} */
                        phase: "uploading" | "uploaded" | "staging" | "staged" | "failed" | "checking" | "checked" | "importing" | "relinking" | "exporting" | "packing" | "finished" | "cancelled";
                        progress?: {
                            settled: number;
                            total: number;
                        };
                        received: number;
                        removeHiddenBlocks: boolean;
                        sha256?: string | null;
                        size: number;
                        /** @description While an import runs its waves: the current wave as the current-th of the total waves it planned; null before it planned, in the relink pass that may follow, in every other phase and for an export */
                        step: {
                            current: number;
                            total: number;
                        } | null;
                        /** @description In phase checked: whether transfer.confirm with conflictMode stop refuses to start, because blocking is above 0; null in every other phase and for an export */
                        stopBlocked: boolean | null;
                        summary: {
                            [key: string]: {
                                [key: string]: number;
                            };
                        } | null;
                        wave: number | null;
                    };
                };
            };
            /** @description nothing chosen, a collection, media or users no export pipeline reads, a locale the site does not have, or omitHiddenBlocks without a chosen collection whose export route names blockFields */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission transfer.export */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description an export of the caller is still running (`details.reason` `limit`) */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the event could not be persisted */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    readTransferExport: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @description In phase checked: how many entries the check pass found conflicting, changed or invalid; null in every other phase and for an export */
                        blocking: number | null;
                        /** @description After the check pass of an import: how many entries an import without includeBroken skips with reason broken-reference (links or media ids that point at nothing), whatever the conflictMode, in total and per area of summary; null before it and for an export */
                        broken: {
                            areas: {
                                [key: string]: number;
                            };
                            total: number;
                        } | null;
                        /** @enum {string|null} */
                        conflictMode: "skip" | "overwrite" | "stop" | null;
                        counts: {
                            content: {
                                [key: string]: number;
                            };
                            framing: number;
                            media: number;
                            users: number;
                        } | null;
                        createdAt: number;
                        expiresAt: number;
                        failure: {
                            limit?: string;
                            line?: number;
                            member?: string;
                            message: string;
                            reason: string;
                        } | null;
                        finishedAt: number | null;
                        hiddenBlocks: {
                            [key: string]: number;
                        } | null;
                        id: string;
                        includeBroken: boolean;
                        /** @enum {string} */
                        kind: "import" | "export";
                        manifest: Record<string, never> | null;
                        /** @enum {string|null} */
                        mode: "migration" | "import" | null;
                        notChecked: {
                            pipeline: string;
                            step: string;
                        }[];
                        omitHiddenBlocks: boolean;
                        /** @description Per collection, the block fields omitHiddenBlocks applies to, resolved as the server's refusal resolves them: for an import once staged, the json fields of the file's collections that their export routes name in blockFields (transfer.check refuses omitHiddenBlocks while it is empty); for an export, the blockFields of its chosen collections, resolved when it started; null before an import is staged */
                        omittableBlockFields: {
                            [key: string]: string[];
                        } | null;
                        /** @description After the check pass of an import: how many entries an import with conflictMode overwrite writes over stored ones, under each choice of includeBroken and removeHiddenBlocks (neither, includeBroken alone, removeHiddenBlocks alone, both), in total and per area of summary */
                        overwrite: {
                            areas: {
                                [key: string]: {
                                    both: number;
                                    includeBroken: number;
                                    neither: number;
                                    removeHiddenBlocks: number;
                                };
                            };
                            total: {
                                both: number;
                                includeBroken: number;
                                neither: number;
                                removeHiddenBlocks: number;
                            };
                        } | null;
                        parts: number;
                        /** @enum {string} */
                        phase: "uploading" | "uploaded" | "staging" | "staged" | "failed" | "checking" | "checked" | "importing" | "relinking" | "exporting" | "packing" | "finished" | "cancelled";
                        progress?: {
                            settled: number;
                            total: number;
                        };
                        received: number;
                        removeHiddenBlocks: boolean;
                        sha256?: string | null;
                        size: number;
                        /** @description While an import runs its waves: the current wave as the current-th of the total waves it planned; null before it planned, in the relink pass that may follow, in every other phase and for an export */
                        step: {
                            current: number;
                            total: number;
                        } | null;
                        /** @description In phase checked: whether transfer.confirm with conflictMode stop refuses to start, because blocking is above 0; null in every other phase and for an export */
                        stopBlocked: boolean | null;
                        summary: {
                            [key: string]: {
                                [key: string]: number;
                            };
                        } | null;
                        wave: number | null;
                    };
                };
            };
            /** @description missing id */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission transfer.export */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no such job, or a job that is not of kind export */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    cancelTransferExport: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        _events: {
                            pipelines: {
                                attempts: number;
                                dead: boolean;
                                error: string | null;
                                event: string;
                                pipeline: string;
                                /** @enum {string} */
                                status: "done" | "error" | "pending" | "queued";
                            }[];
                            /** @enum {string} */
                            status: "done" | "error" | "pending" | "queued";
                        };
                        /** @description In phase checked: how many entries the check pass found conflicting, changed or invalid; null in every other phase and for an export */
                        blocking: number | null;
                        /** @description After the check pass of an import: how many entries an import without includeBroken skips with reason broken-reference (links or media ids that point at nothing), whatever the conflictMode, in total and per area of summary; null before it and for an export */
                        broken: {
                            areas: {
                                [key: string]: number;
                            };
                            total: number;
                        } | null;
                        /** @enum {string|null} */
                        conflictMode: "skip" | "overwrite" | "stop" | null;
                        counts: {
                            content: {
                                [key: string]: number;
                            };
                            framing: number;
                            media: number;
                            users: number;
                        } | null;
                        createdAt: number;
                        expiresAt: number;
                        failure: {
                            limit?: string;
                            line?: number;
                            member?: string;
                            message: string;
                            reason: string;
                        } | null;
                        finishedAt: number | null;
                        hiddenBlocks: {
                            [key: string]: number;
                        } | null;
                        id: string;
                        includeBroken: boolean;
                        /** @enum {string} */
                        kind: "import" | "export";
                        manifest: Record<string, never> | null;
                        /** @enum {string|null} */
                        mode: "migration" | "import" | null;
                        notChecked: {
                            pipeline: string;
                            step: string;
                        }[];
                        omitHiddenBlocks: boolean;
                        /** @description Per collection, the block fields omitHiddenBlocks applies to, resolved as the server's refusal resolves them: for an import once staged, the json fields of the file's collections that their export routes name in blockFields (transfer.check refuses omitHiddenBlocks while it is empty); for an export, the blockFields of its chosen collections, resolved when it started; null before an import is staged */
                        omittableBlockFields: {
                            [key: string]: string[];
                        } | null;
                        /** @description After the check pass of an import: how many entries an import with conflictMode overwrite writes over stored ones, under each choice of includeBroken and removeHiddenBlocks (neither, includeBroken alone, removeHiddenBlocks alone, both), in total and per area of summary */
                        overwrite: {
                            areas: {
                                [key: string]: {
                                    both: number;
                                    includeBroken: number;
                                    neither: number;
                                    removeHiddenBlocks: number;
                                };
                            };
                            total: {
                                both: number;
                                includeBroken: number;
                                neither: number;
                                removeHiddenBlocks: number;
                            };
                        } | null;
                        parts: number;
                        /** @enum {string} */
                        phase: "uploading" | "uploaded" | "staging" | "staged" | "failed" | "checking" | "checked" | "importing" | "relinking" | "exporting" | "packing" | "finished" | "cancelled";
                        progress?: {
                            settled: number;
                            total: number;
                        };
                        received: number;
                        removeHiddenBlocks: boolean;
                        sha256?: string | null;
                        size: number;
                        /** @description While an import runs its waves: the current wave as the current-th of the total waves it planned; null before it planned, in the relink pass that may follow, in every other phase and for an export */
                        step: {
                            current: number;
                            total: number;
                        } | null;
                        /** @description In phase checked: whether transfer.confirm with conflictMode stop refuses to start, because blocking is above 0; null in every other phase and for an export */
                        stopBlocked: boolean | null;
                        summary: {
                            [key: string]: {
                                [key: string]: number;
                            };
                        } | null;
                        wave: number | null;
                    };
                };
            };
            /** @description missing id */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission transfer.export */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no such job, or a job that is not of kind export */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the job is past cancelling */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the event could not be persisted */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    downloadTransferExport: {
        parameters: {
            query?: {
                part?: number;
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description the file */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": string;
                };
            };
            /** @description missing id or a malformed part */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the caller did not start the export (`details.reason` `creator`) */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no such export, or no such part */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the export is not finished (`details.reason` `phase`) */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    describeTransferExport: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    content?: string[];
                    locales?: string[];
                    media?: boolean;
                    omitHiddenBlocks?: boolean;
                    users?: boolean;
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        omittableBlockFields: {
                            [key: string]: string[];
                        };
                    };
                };
            };
            /** @description nothing chosen, a collection, media or users no export pipeline reads, a locale the site does not have, or omitHiddenBlocks without a chosen collection whose export route names blockFields */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission transfer.export */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    readRunningTransferExports: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: {
                            createdAt: number;
                            id: string;
                            /** @enum {string} */
                            kind: "import" | "export";
                            mine: boolean;
                            /** @enum {string} */
                            phase: "uploading" | "uploaded" | "staging" | "staged" | "checking" | "checked" | "importing" | "relinking" | "exporting" | "packing";
                        }[];
                        total: number;
                    };
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission transfer.export */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    readTransferJob: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @description In phase checked: how many entries the check pass found conflicting, changed or invalid; null in every other phase and for an export */
                        blocking: number | null;
                        /** @description After the check pass of an import: how many entries an import without includeBroken skips with reason broken-reference (links or media ids that point at nothing), whatever the conflictMode, in total and per area of summary; null before it and for an export */
                        broken: {
                            areas: {
                                [key: string]: number;
                            };
                            total: number;
                        } | null;
                        /** @enum {string|null} */
                        conflictMode: "skip" | "overwrite" | "stop" | null;
                        counts: {
                            content: {
                                [key: string]: number;
                            };
                            framing: number;
                            media: number;
                            users: number;
                        } | null;
                        createdAt: number;
                        expiresAt: number;
                        failure: {
                            limit?: string;
                            line?: number;
                            member?: string;
                            message: string;
                            reason: string;
                        } | null;
                        finishedAt: number | null;
                        hiddenBlocks: {
                            [key: string]: number;
                        } | null;
                        id: string;
                        includeBroken: boolean;
                        /** @enum {string} */
                        kind: "import" | "export";
                        manifest: Record<string, never> | null;
                        /** @enum {string|null} */
                        mode: "migration" | "import" | null;
                        notChecked: {
                            pipeline: string;
                            step: string;
                        }[];
                        omitHiddenBlocks: boolean;
                        /** @description Per collection, the block fields omitHiddenBlocks applies to, resolved as the server's refusal resolves them: for an import once staged, the json fields of the file's collections that their export routes name in blockFields (transfer.check refuses omitHiddenBlocks while it is empty); for an export, the blockFields of its chosen collections, resolved when it started; null before an import is staged */
                        omittableBlockFields: {
                            [key: string]: string[];
                        } | null;
                        /** @description After the check pass of an import: how many entries an import with conflictMode overwrite writes over stored ones, under each choice of includeBroken and removeHiddenBlocks (neither, includeBroken alone, removeHiddenBlocks alone, both), in total and per area of summary */
                        overwrite: {
                            areas: {
                                [key: string]: {
                                    both: number;
                                    includeBroken: number;
                                    neither: number;
                                    removeHiddenBlocks: number;
                                };
                            };
                            total: {
                                both: number;
                                includeBroken: number;
                                neither: number;
                                removeHiddenBlocks: number;
                            };
                        } | null;
                        parts: number;
                        /** @enum {string} */
                        phase: "uploading" | "uploaded" | "staging" | "staged" | "failed" | "checking" | "checked" | "importing" | "relinking" | "exporting" | "packing" | "finished" | "cancelled";
                        progress?: {
                            settled: number;
                            total: number;
                        };
                        received: number;
                        removeHiddenBlocks: boolean;
                        sha256?: string | null;
                        size: number;
                        /** @description While an import runs its waves: the current wave as the current-th of the total waves it planned; null before it planned, in the relink pass that may follow, in every other phase and for an export */
                        step: {
                            current: number;
                            total: number;
                        } | null;
                        /** @description In phase checked: whether transfer.confirm with conflictMode stop refuses to start, because blocking is above 0; null in every other phase and for an export */
                        stopBlocked: boolean | null;
                        summary: {
                            [key: string]: {
                                [key: string]: number;
                            };
                        } | null;
                        wave: number | null;
                    };
                };
            };
            /** @description missing id */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission transfer.import */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no such job, or a job that is not of kind import */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    cancelTransferJob: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        _events: {
                            pipelines: {
                                attempts: number;
                                dead: boolean;
                                error: string | null;
                                event: string;
                                pipeline: string;
                                /** @enum {string} */
                                status: "done" | "error" | "pending" | "queued";
                            }[];
                            /** @enum {string} */
                            status: "done" | "error" | "pending" | "queued";
                        };
                        /** @description In phase checked: how many entries the check pass found conflicting, changed or invalid; null in every other phase and for an export */
                        blocking: number | null;
                        /** @description After the check pass of an import: how many entries an import without includeBroken skips with reason broken-reference (links or media ids that point at nothing), whatever the conflictMode, in total and per area of summary; null before it and for an export */
                        broken: {
                            areas: {
                                [key: string]: number;
                            };
                            total: number;
                        } | null;
                        /** @enum {string|null} */
                        conflictMode: "skip" | "overwrite" | "stop" | null;
                        counts: {
                            content: {
                                [key: string]: number;
                            };
                            framing: number;
                            media: number;
                            users: number;
                        } | null;
                        createdAt: number;
                        expiresAt: number;
                        failure: {
                            limit?: string;
                            line?: number;
                            member?: string;
                            message: string;
                            reason: string;
                        } | null;
                        finishedAt: number | null;
                        hiddenBlocks: {
                            [key: string]: number;
                        } | null;
                        id: string;
                        includeBroken: boolean;
                        /** @enum {string} */
                        kind: "import" | "export";
                        manifest: Record<string, never> | null;
                        /** @enum {string|null} */
                        mode: "migration" | "import" | null;
                        notChecked: {
                            pipeline: string;
                            step: string;
                        }[];
                        omitHiddenBlocks: boolean;
                        /** @description Per collection, the block fields omitHiddenBlocks applies to, resolved as the server's refusal resolves them: for an import once staged, the json fields of the file's collections that their export routes name in blockFields (transfer.check refuses omitHiddenBlocks while it is empty); for an export, the blockFields of its chosen collections, resolved when it started; null before an import is staged */
                        omittableBlockFields: {
                            [key: string]: string[];
                        } | null;
                        /** @description After the check pass of an import: how many entries an import with conflictMode overwrite writes over stored ones, under each choice of includeBroken and removeHiddenBlocks (neither, includeBroken alone, removeHiddenBlocks alone, both), in total and per area of summary */
                        overwrite: {
                            areas: {
                                [key: string]: {
                                    both: number;
                                    includeBroken: number;
                                    neither: number;
                                    removeHiddenBlocks: number;
                                };
                            };
                            total: {
                                both: number;
                                includeBroken: number;
                                neither: number;
                                removeHiddenBlocks: number;
                            };
                        } | null;
                        parts: number;
                        /** @enum {string} */
                        phase: "uploading" | "uploaded" | "staging" | "staged" | "failed" | "checking" | "checked" | "importing" | "relinking" | "exporting" | "packing" | "finished" | "cancelled";
                        progress?: {
                            settled: number;
                            total: number;
                        };
                        received: number;
                        removeHiddenBlocks: boolean;
                        sha256?: string | null;
                        size: number;
                        /** @description While an import runs its waves: the current wave as the current-th of the total waves it planned; null before it planned, in the relink pass that may follow, in every other phase and for an export */
                        step: {
                            current: number;
                            total: number;
                        } | null;
                        /** @description In phase checked: whether transfer.confirm with conflictMode stop refuses to start, because blocking is above 0; null in every other phase and for an export */
                        stopBlocked: boolean | null;
                        summary: {
                            [key: string]: {
                                [key: string]: number;
                            };
                        } | null;
                        wave: number | null;
                    };
                };
            };
            /** @description missing id */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission transfer.import */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no such job, or a job that is not of kind import */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the job is past cancelling */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the event could not be persisted */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    checkTransferJob: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @enum {string} */
                    mode: "migration" | "import";
                    omitHiddenBlocks?: boolean;
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @description In phase checked: how many entries the check pass found conflicting, changed or invalid; null in every other phase and for an export */
                        blocking: number | null;
                        /** @description After the check pass of an import: how many entries an import without includeBroken skips with reason broken-reference (links or media ids that point at nothing), whatever the conflictMode, in total and per area of summary; null before it and for an export */
                        broken: {
                            areas: {
                                [key: string]: number;
                            };
                            total: number;
                        } | null;
                        /** @enum {string|null} */
                        conflictMode: "skip" | "overwrite" | "stop" | null;
                        counts: {
                            content: {
                                [key: string]: number;
                            };
                            framing: number;
                            media: number;
                            users: number;
                        } | null;
                        createdAt: number;
                        expiresAt: number;
                        failure: {
                            limit?: string;
                            line?: number;
                            member?: string;
                            message: string;
                            reason: string;
                        } | null;
                        finishedAt: number | null;
                        hiddenBlocks: {
                            [key: string]: number;
                        } | null;
                        id: string;
                        includeBroken: boolean;
                        /** @enum {string} */
                        kind: "import" | "export";
                        manifest: Record<string, never> | null;
                        /** @enum {string|null} */
                        mode: "migration" | "import" | null;
                        notChecked: {
                            pipeline: string;
                            step: string;
                        }[];
                        omitHiddenBlocks: boolean;
                        /** @description Per collection, the block fields omitHiddenBlocks applies to, resolved as the server's refusal resolves them: for an import once staged, the json fields of the file's collections that their export routes name in blockFields (transfer.check refuses omitHiddenBlocks while it is empty); for an export, the blockFields of its chosen collections, resolved when it started; null before an import is staged */
                        omittableBlockFields: {
                            [key: string]: string[];
                        } | null;
                        /** @description After the check pass of an import: how many entries an import with conflictMode overwrite writes over stored ones, under each choice of includeBroken and removeHiddenBlocks (neither, includeBroken alone, removeHiddenBlocks alone, both), in total and per area of summary */
                        overwrite: {
                            areas: {
                                [key: string]: {
                                    both: number;
                                    includeBroken: number;
                                    neither: number;
                                    removeHiddenBlocks: number;
                                };
                            };
                            total: {
                                both: number;
                                includeBroken: number;
                                neither: number;
                                removeHiddenBlocks: number;
                            };
                        } | null;
                        parts: number;
                        /** @enum {string} */
                        phase: "uploading" | "uploaded" | "staging" | "staged" | "failed" | "checking" | "checked" | "importing" | "relinking" | "exporting" | "packing" | "finished" | "cancelled";
                        progress?: {
                            settled: number;
                            total: number;
                        };
                        received: number;
                        removeHiddenBlocks: boolean;
                        sha256?: string | null;
                        size: number;
                        /** @description While an import runs its waves: the current wave as the current-th of the total waves it planned; null before it planned, in the relink pass that may follow, in every other phase and for an export */
                        step: {
                            current: number;
                            total: number;
                        } | null;
                        /** @description In phase checked: whether transfer.confirm with conflictMode stop refuses to start, because blocking is above 0; null in every other phase and for an export */
                        stopBlocked: boolean | null;
                        summary: {
                            [key: string]: {
                                [key: string]: number;
                            };
                        } | null;
                        wave: number | null;
                    };
                };
            };
            /** @description missing id or mode, an omitHiddenBlocks that is not a boolean, or omitHiddenBlocks when no collection of the file has an export route that names blockFields (`details.reason` `omit-hidden-blocks`) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission transfer.import */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no job params.id of the caller */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the job is neither staged nor checked */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    confirmTransferJob: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @enum {string} */
                    conflictMode?: "skip" | "overwrite" | "stop";
                    includeBroken?: boolean;
                    removeHiddenBlocks?: boolean;
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        _events: {
                            pipelines: {
                                attempts: number;
                                dead: boolean;
                                error: string | null;
                                event: string;
                                pipeline: string;
                                /** @enum {string} */
                                status: "done" | "error" | "pending" | "queued";
                            }[];
                            /** @enum {string} */
                            status: "done" | "error" | "pending" | "queued";
                        };
                        /** @description In phase checked: how many entries the check pass found conflicting, changed or invalid; null in every other phase and for an export */
                        blocking: number | null;
                        /** @description After the check pass of an import: how many entries an import without includeBroken skips with reason broken-reference (links or media ids that point at nothing), whatever the conflictMode, in total and per area of summary; null before it and for an export */
                        broken: {
                            areas: {
                                [key: string]: number;
                            };
                            total: number;
                        } | null;
                        /** @enum {string|null} */
                        conflictMode: "skip" | "overwrite" | "stop" | null;
                        counts: {
                            content: {
                                [key: string]: number;
                            };
                            framing: number;
                            media: number;
                            users: number;
                        } | null;
                        createdAt: number;
                        expiresAt: number;
                        failure: {
                            limit?: string;
                            line?: number;
                            member?: string;
                            message: string;
                            reason: string;
                        } | null;
                        finishedAt: number | null;
                        hiddenBlocks: {
                            [key: string]: number;
                        } | null;
                        id: string;
                        includeBroken: boolean;
                        /** @enum {string} */
                        kind: "import" | "export";
                        manifest: Record<string, never> | null;
                        /** @enum {string|null} */
                        mode: "migration" | "import" | null;
                        notChecked: {
                            pipeline: string;
                            step: string;
                        }[];
                        omitHiddenBlocks: boolean;
                        /** @description Per collection, the block fields omitHiddenBlocks applies to, resolved as the server's refusal resolves them: for an import once staged, the json fields of the file's collections that their export routes name in blockFields (transfer.check refuses omitHiddenBlocks while it is empty); for an export, the blockFields of its chosen collections, resolved when it started; null before an import is staged */
                        omittableBlockFields: {
                            [key: string]: string[];
                        } | null;
                        /** @description After the check pass of an import: how many entries an import with conflictMode overwrite writes over stored ones, under each choice of includeBroken and removeHiddenBlocks (neither, includeBroken alone, removeHiddenBlocks alone, both), in total and per area of summary */
                        overwrite: {
                            areas: {
                                [key: string]: {
                                    both: number;
                                    includeBroken: number;
                                    neither: number;
                                    removeHiddenBlocks: number;
                                };
                            };
                            total: {
                                both: number;
                                includeBroken: number;
                                neither: number;
                                removeHiddenBlocks: number;
                            };
                        } | null;
                        parts: number;
                        /** @enum {string} */
                        phase: "uploading" | "uploaded" | "staging" | "staged" | "failed" | "checking" | "checked" | "importing" | "relinking" | "exporting" | "packing" | "finished" | "cancelled";
                        progress?: {
                            settled: number;
                            total: number;
                        };
                        received: number;
                        removeHiddenBlocks: boolean;
                        sha256?: string | null;
                        size: number;
                        /** @description While an import runs its waves: the current wave as the current-th of the total waves it planned; null before it planned, in the relink pass that may follow, in every other phase and for an export */
                        step: {
                            current: number;
                            total: number;
                        } | null;
                        /** @description In phase checked: whether transfer.confirm with conflictMode stop refuses to start, because blocking is above 0; null in every other phase and for an export */
                        stopBlocked: boolean | null;
                        summary: {
                            [key: string]: {
                                [key: string]: number;
                            };
                        } | null;
                        wave: number | null;
                    };
                };
            };
            /** @description missing id, an invalid conflictMode, includeBroken or removeHiddenBlocks, or removeHiddenBlocks with a conflictMode other than overwrite */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the caller did not create the job (`details.reason` `creator`) */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no such job */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the job is not checked, or stop mode and the check found conflicting, changed or invalid entries (`details.reason` `stop`) */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the event could not be persisted */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    readTransferReport: {
        parameters: {
            query?: {
                limit?: number;
                offset?: number;
                outcome?: string;
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: {
                            /** @enum {string} */
                            area: "content" | "media" | "framing" | "users" | "details" | "flag";
                            attempts: number;
                            /** @enum {string|null} */
                            check: "new" | "unchanged" | "changed" | "conflict" | "invalid" | null;
                            collection: string | null;
                            entry: number;
                            failure: {
                                code: string;
                                fields?: unknown;
                                message?: string;
                                reason?: string;
                                step?: string;
                            } | null;
                            label: string | null;
                            locale: string | null;
                            notes: {
                                document: string;
                                field?: string;
                                locale?: string;
                                reason: string;
                                value?: string;
                                written?: string;
                            }[];
                            /** @enum {string|null} */
                            outcome: "created" | "updated" | "unchanged" | "skipped" | "failed" | "cancelled" | "deferred" | null;
                            /** @description After the check pass of an import: what an import with conflictMode overwrite does with the entry. With every option of requires on, action replace writes over the stored entry, write writes one not stored yet, unchanged and skip (with reason) leave it alone; without one of requires it is skipped instead */
                            overwrite: {
                                /** @enum {string} */
                                action: "replace" | "write" | "unchanged" | "skip";
                                reason: string | null;
                                requires: ("includeBroken" | "removeHiddenBlocks")[];
                            } | null;
                            passes: ("check" | "import" | "relink")[];
                            problems: {
                                broken?: {
                                    field: string;
                                    id: string;
                                    target: string;
                                    /** @enum {string} */
                                    via: "field" | "body";
                                }[];
                                cycle?: string[];
                                defer?: string[];
                                hiddenBlocks?: {
                                    count: number | null;
                                    field: string;
                                }[];
                                missing?: {
                                    field: string;
                                    id: string;
                                    target: string;
                                    /** @enum {string} */
                                    via: "field" | "body";
                                }[];
                                path?: Record<string, never>;
                            };
                            reason: string | null;
                            sourceId: string | null;
                            targetId: string | null;
                        }[];
                        total: number;
                    };
                };
            };
            /** @description missing id, or an invalid limit or offset */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission transfer.import */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no such job, or a job that is not of kind import */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    retryTransferJob: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @description In phase checked: how many entries the check pass found conflicting, changed or invalid; null in every other phase and for an export */
                        blocking: number | null;
                        /** @description After the check pass of an import: how many entries an import without includeBroken skips with reason broken-reference (links or media ids that point at nothing), whatever the conflictMode, in total and per area of summary; null before it and for an export */
                        broken: {
                            areas: {
                                [key: string]: number;
                            };
                            total: number;
                        } | null;
                        /** @enum {string|null} */
                        conflictMode: "skip" | "overwrite" | "stop" | null;
                        counts: {
                            content: {
                                [key: string]: number;
                            };
                            framing: number;
                            media: number;
                            users: number;
                        } | null;
                        createdAt: number;
                        expiresAt: number;
                        failure: {
                            limit?: string;
                            line?: number;
                            member?: string;
                            message: string;
                            reason: string;
                        } | null;
                        finishedAt: number | null;
                        hiddenBlocks: {
                            [key: string]: number;
                        } | null;
                        id: string;
                        includeBroken: boolean;
                        /** @enum {string} */
                        kind: "import" | "export";
                        manifest: Record<string, never> | null;
                        /** @enum {string|null} */
                        mode: "migration" | "import" | null;
                        notChecked: {
                            pipeline: string;
                            step: string;
                        }[];
                        omitHiddenBlocks: boolean;
                        /** @description Per collection, the block fields omitHiddenBlocks applies to, resolved as the server's refusal resolves them: for an import once staged, the json fields of the file's collections that their export routes name in blockFields (transfer.check refuses omitHiddenBlocks while it is empty); for an export, the blockFields of its chosen collections, resolved when it started; null before an import is staged */
                        omittableBlockFields: {
                            [key: string]: string[];
                        } | null;
                        /** @description After the check pass of an import: how many entries an import with conflictMode overwrite writes over stored ones, under each choice of includeBroken and removeHiddenBlocks (neither, includeBroken alone, removeHiddenBlocks alone, both), in total and per area of summary */
                        overwrite: {
                            areas: {
                                [key: string]: {
                                    both: number;
                                    includeBroken: number;
                                    neither: number;
                                    removeHiddenBlocks: number;
                                };
                            };
                            total: {
                                both: number;
                                includeBroken: number;
                                neither: number;
                                removeHiddenBlocks: number;
                            };
                        } | null;
                        parts: number;
                        /** @enum {string} */
                        phase: "uploading" | "uploaded" | "staging" | "staged" | "failed" | "checking" | "checked" | "importing" | "relinking" | "exporting" | "packing" | "finished" | "cancelled";
                        progress?: {
                            settled: number;
                            total: number;
                        };
                        received: number;
                        removeHiddenBlocks: boolean;
                        sha256?: string | null;
                        size: number;
                        /** @description While an import runs its waves: the current wave as the current-th of the total waves it planned; null before it planned, in the relink pass that may follow, in every other phase and for an export */
                        step: {
                            current: number;
                            total: number;
                        } | null;
                        /** @description In phase checked: whether transfer.confirm with conflictMode stop refuses to start, because blocking is above 0; null in every other phase and for an export */
                        stopBlocked: boolean | null;
                        summary: {
                            [key: string]: {
                                [key: string]: number;
                            };
                        } | null;
                        wave: number | null;
                    };
                };
            };
            /** @description missing id */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the caller did not create the job (`details.reason` `creator`) */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no such job */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the job is not finished or has no failed entries */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    stageTransfer: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @description In phase checked: how many entries the check pass found conflicting, changed or invalid; null in every other phase and for an export */
                        blocking: number | null;
                        /** @description After the check pass of an import: how many entries an import without includeBroken skips with reason broken-reference (links or media ids that point at nothing), whatever the conflictMode, in total and per area of summary; null before it and for an export */
                        broken: {
                            areas: {
                                [key: string]: number;
                            };
                            total: number;
                        } | null;
                        /** @enum {string|null} */
                        conflictMode: "skip" | "overwrite" | "stop" | null;
                        counts: {
                            content: {
                                [key: string]: number;
                            };
                            framing: number;
                            media: number;
                            users: number;
                        } | null;
                        createdAt: number;
                        expiresAt: number;
                        failure: {
                            limit?: string;
                            line?: number;
                            member?: string;
                            message: string;
                            reason: string;
                        } | null;
                        finishedAt: number | null;
                        hiddenBlocks: {
                            [key: string]: number;
                        } | null;
                        id: string;
                        includeBroken: boolean;
                        /** @enum {string} */
                        kind: "import" | "export";
                        manifest: Record<string, never> | null;
                        /** @enum {string|null} */
                        mode: "migration" | "import" | null;
                        notChecked: {
                            pipeline: string;
                            step: string;
                        }[];
                        omitHiddenBlocks: boolean;
                        /** @description Per collection, the block fields omitHiddenBlocks applies to, resolved as the server's refusal resolves them: for an import once staged, the json fields of the file's collections that their export routes name in blockFields (transfer.check refuses omitHiddenBlocks while it is empty); for an export, the blockFields of its chosen collections, resolved when it started; null before an import is staged */
                        omittableBlockFields: {
                            [key: string]: string[];
                        } | null;
                        /** @description After the check pass of an import: how many entries an import with conflictMode overwrite writes over stored ones, under each choice of includeBroken and removeHiddenBlocks (neither, includeBroken alone, removeHiddenBlocks alone, both), in total and per area of summary */
                        overwrite: {
                            areas: {
                                [key: string]: {
                                    both: number;
                                    includeBroken: number;
                                    neither: number;
                                    removeHiddenBlocks: number;
                                };
                            };
                            total: {
                                both: number;
                                includeBroken: number;
                                neither: number;
                                removeHiddenBlocks: number;
                            };
                        } | null;
                        parts: number;
                        /** @enum {string} */
                        phase: "uploading" | "uploaded" | "staging" | "staged" | "failed" | "checking" | "checked" | "importing" | "relinking" | "exporting" | "packing" | "finished" | "cancelled";
                        progress?: {
                            settled: number;
                            total: number;
                        };
                        received: number;
                        removeHiddenBlocks: boolean;
                        sha256?: string | null;
                        size: number;
                        /** @description While an import runs its waves: the current wave as the current-th of the total waves it planned; null before it planned, in the relink pass that may follow, in every other phase and for an export */
                        step: {
                            current: number;
                            total: number;
                        } | null;
                        /** @description In phase checked: whether transfer.confirm with conflictMode stop refuses to start, because blocking is above 0; null in every other phase and for an export */
                        stopBlocked: boolean | null;
                        summary: {
                            [key: string]: {
                                [key: string]: number;
                            };
                        } | null;
                        wave: number | null;
                    };
                };
            };
            /** @description the file is refused: details.reason names why (archive, format, format-version, invalid-entry, duplicate-id, checksum, limit) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission transfer.import */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no upload params.id of the caller */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the upload is not complete or is staged already */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the file is neither a ZIP archive nor JSON */
            415: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    readRunningTransferJobs: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: {
                            createdAt: number;
                            id: string;
                            /** @enum {string} */
                            kind: "import" | "export";
                            mine: boolean;
                            /** @enum {string} */
                            phase: "uploading" | "uploaded" | "staging" | "staged" | "checking" | "checked" | "importing" | "relinking" | "exporting" | "packing";
                        }[];
                        total: number;
                    };
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission transfer.import */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    createTransferUpload: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    sha256: string;
                    size: number;
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        _events: {
                            pipelines: {
                                attempts: number;
                                dead: boolean;
                                error: string | null;
                                event: string;
                                pipeline: string;
                                /** @enum {string} */
                                status: "done" | "error" | "pending" | "queued";
                            }[];
                            /** @enum {string} */
                            status: "done" | "error" | "pending" | "queued";
                        };
                        /** @description In phase checked: how many entries the check pass found conflicting, changed or invalid; null in every other phase and for an export */
                        blocking: number | null;
                        /** @description After the check pass of an import: how many entries an import without includeBroken skips with reason broken-reference (links or media ids that point at nothing), whatever the conflictMode, in total and per area of summary; null before it and for an export */
                        broken: {
                            areas: {
                                [key: string]: number;
                            };
                            total: number;
                        } | null;
                        /** @enum {string|null} */
                        conflictMode: "skip" | "overwrite" | "stop" | null;
                        counts: {
                            content: {
                                [key: string]: number;
                            };
                            framing: number;
                            media: number;
                            users: number;
                        } | null;
                        createdAt: number;
                        expiresAt: number;
                        failure: {
                            limit?: string;
                            line?: number;
                            member?: string;
                            message: string;
                            reason: string;
                        } | null;
                        finishedAt: number | null;
                        hiddenBlocks: {
                            [key: string]: number;
                        } | null;
                        id: string;
                        includeBroken: boolean;
                        /** @enum {string} */
                        kind: "import" | "export";
                        manifest: Record<string, never> | null;
                        /** @enum {string|null} */
                        mode: "migration" | "import" | null;
                        notChecked: {
                            pipeline: string;
                            step: string;
                        }[];
                        omitHiddenBlocks: boolean;
                        /** @description Per collection, the block fields omitHiddenBlocks applies to, resolved as the server's refusal resolves them: for an import once staged, the json fields of the file's collections that their export routes name in blockFields (transfer.check refuses omitHiddenBlocks while it is empty); for an export, the blockFields of its chosen collections, resolved when it started; null before an import is staged */
                        omittableBlockFields: {
                            [key: string]: string[];
                        } | null;
                        /** @description After the check pass of an import: how many entries an import with conflictMode overwrite writes over stored ones, under each choice of includeBroken and removeHiddenBlocks (neither, includeBroken alone, removeHiddenBlocks alone, both), in total and per area of summary */
                        overwrite: {
                            areas: {
                                [key: string]: {
                                    both: number;
                                    includeBroken: number;
                                    neither: number;
                                    removeHiddenBlocks: number;
                                };
                            };
                            total: {
                                both: number;
                                includeBroken: number;
                                neither: number;
                                removeHiddenBlocks: number;
                            };
                        } | null;
                        parts: number;
                        /** @enum {string} */
                        phase: "uploading" | "uploaded" | "staging" | "staged" | "failed" | "checking" | "checked" | "importing" | "relinking" | "exporting" | "packing" | "finished" | "cancelled";
                        progress?: {
                            settled: number;
                            total: number;
                        };
                        received: number;
                        removeHiddenBlocks: boolean;
                        sha256?: string | null;
                        size: number;
                        /** @description While an import runs its waves: the current wave as the current-th of the total waves it planned; null before it planned, in the relink pass that may follow, in every other phase and for an export */
                        step: {
                            current: number;
                            total: number;
                        } | null;
                        /** @description In phase checked: whether transfer.confirm with conflictMode stop refuses to start, because blocking is above 0; null in every other phase and for an export */
                        stopBlocked: boolean | null;
                        summary: {
                            [key: string]: {
                                [key: string]: number;
                            };
                        } | null;
                        wave: number | null;
                    };
                };
            };
            /** @description missing or malformed size or sha256 */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission transfer.import */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the caller has maxOpenUploads uploads open */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the size exceeds maxArchiveBytes */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the event could not be persisted */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    uploadTransferPart: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "multipart/form-data": {
                    /** Format: binary */
                    file: string;
                    part?: string;
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @description In phase checked: how many entries the check pass found conflicting, changed or invalid; null in every other phase and for an export */
                        blocking: number | null;
                        /** @description After the check pass of an import: how many entries an import without includeBroken skips with reason broken-reference (links or media ids that point at nothing), whatever the conflictMode, in total and per area of summary; null before it and for an export */
                        broken: {
                            areas: {
                                [key: string]: number;
                            };
                            total: number;
                        } | null;
                        /** @enum {string|null} */
                        conflictMode: "skip" | "overwrite" | "stop" | null;
                        counts: {
                            content: {
                                [key: string]: number;
                            };
                            framing: number;
                            media: number;
                            users: number;
                        } | null;
                        createdAt: number;
                        expiresAt: number;
                        failure: {
                            limit?: string;
                            line?: number;
                            member?: string;
                            message: string;
                            reason: string;
                        } | null;
                        finishedAt: number | null;
                        hiddenBlocks: {
                            [key: string]: number;
                        } | null;
                        id: string;
                        includeBroken: boolean;
                        /** @enum {string} */
                        kind: "import" | "export";
                        manifest: Record<string, never> | null;
                        /** @enum {string|null} */
                        mode: "migration" | "import" | null;
                        notChecked: {
                            pipeline: string;
                            step: string;
                        }[];
                        omitHiddenBlocks: boolean;
                        /** @description Per collection, the block fields omitHiddenBlocks applies to, resolved as the server's refusal resolves them: for an import once staged, the json fields of the file's collections that their export routes name in blockFields (transfer.check refuses omitHiddenBlocks while it is empty); for an export, the blockFields of its chosen collections, resolved when it started; null before an import is staged */
                        omittableBlockFields: {
                            [key: string]: string[];
                        } | null;
                        /** @description After the check pass of an import: how many entries an import with conflictMode overwrite writes over stored ones, under each choice of includeBroken and removeHiddenBlocks (neither, includeBroken alone, removeHiddenBlocks alone, both), in total and per area of summary */
                        overwrite: {
                            areas: {
                                [key: string]: {
                                    both: number;
                                    includeBroken: number;
                                    neither: number;
                                    removeHiddenBlocks: number;
                                };
                            };
                            total: {
                                both: number;
                                includeBroken: number;
                                neither: number;
                                removeHiddenBlocks: number;
                            };
                        } | null;
                        parts: number;
                        /** @enum {string} */
                        phase: "uploading" | "uploaded" | "staging" | "staged" | "failed" | "checking" | "checked" | "importing" | "relinking" | "exporting" | "packing" | "finished" | "cancelled";
                        progress?: {
                            settled: number;
                            total: number;
                        };
                        received: number;
                        removeHiddenBlocks: boolean;
                        sha256?: string | null;
                        size: number;
                        /** @description While an import runs its waves: the current wave as the current-th of the total waves it planned; null before it planned, in the relink pass that may follow, in every other phase and for an export */
                        step: {
                            current: number;
                            total: number;
                        } | null;
                        /** @description In phase checked: whether transfer.confirm with conflictMode stop refuses to start, because blocking is above 0; null in every other phase and for an export */
                        stopBlocked: boolean | null;
                        summary: {
                            [key: string]: {
                                [key: string]: number;
                            };
                        } | null;
                        wave: number | null;
                    };
                };
            };
            /** @description missing id or part, not exactly one file, an empty part, or a file that fails its SHA-256 (the upload is then failed) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission transfer.import */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no upload params.id of the caller */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description a part out of order, or an upload that takes no more parts */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the part goes past the declared size */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    listBlogTranslationStates: {
        parameters: {
            query?: {
                ids?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        id: string;
                        locales: {
                            [key: string]: {
                                /** @description the sourceChangedAt this locale was saved or confirmed on */
                                basedOn: number | null;
                                changedAt: number | null;
                                /** @description translated, and the default locale changed after it */
                                stale: boolean;
                                translated: boolean;
                            };
                        };
                        /** @description the default locale */
                        source: string;
                        /** @description when the localized content of the default locale last changed; null if never recorded */
                        sourceChangedAt: number | null;
                    }[];
                };
            };
            /** @description missing ids or more than 200 ids */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission blog.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    readBlogTranslationState: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        id: string;
                        locales: {
                            [key: string]: {
                                /** @description the sourceChangedAt this locale was saved or confirmed on */
                                basedOn: number | null;
                                changedAt: number | null;
                                /** @description translated, and the default locale changed after it */
                                stale: boolean;
                                translated: boolean;
                            };
                        };
                        /** @description the default locale */
                        source: string;
                        /** @description when the localized content of the default locale last changed; null if never recorded */
                        sourceChangedAt: number | null;
                    };
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission blog.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    markBlogTranslationCurrent: {
        parameters: {
            query: {
                expectedUpdatedAt: number;
                locale?: "de" | "en";
            };
            header?: never;
            path: {
                id: string;
                locale: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        id: string;
                        locales: {
                            [key: string]: {
                                /** @description the sourceChangedAt this locale was saved or confirmed on */
                                basedOn: number | null;
                                changedAt: number | null;
                                /** @description translated, and the default locale changed after it */
                                stale: boolean;
                                translated: boolean;
                            };
                        };
                        /** @description the default locale */
                        source: string;
                        /** @description when the localized content of the default locale last changed; null if never recorded */
                        sourceChangedAt: number | null;
                    };
                };
            };
            /** @description unknown locale, the default locale, or missing id, missing expectedUpdatedAt */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission blog.write */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description document or translation not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the stored updatedAt differs from expectedUpdatedAt */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    listPagesTranslationStates: {
        parameters: {
            query?: {
                ids?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        id: string;
                        locales: {
                            [key: string]: {
                                /** @description the sourceChangedAt this locale was saved or confirmed on */
                                basedOn: number | null;
                                changedAt: number | null;
                                /** @description translated, and the default locale changed after it */
                                stale: boolean;
                                translated: boolean;
                            };
                        };
                        /** @description the default locale */
                        source: string;
                        /** @description when the localized content of the default locale last changed; null if never recorded */
                        sourceChangedAt: number | null;
                    }[];
                };
            };
            /** @description missing ids or more than 200 ids */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission pages.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    readPageTranslationState: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        id: string;
                        locales: {
                            [key: string]: {
                                /** @description the sourceChangedAt this locale was saved or confirmed on */
                                basedOn: number | null;
                                changedAt: number | null;
                                /** @description translated, and the default locale changed after it */
                                stale: boolean;
                                translated: boolean;
                            };
                        };
                        /** @description the default locale */
                        source: string;
                        /** @description when the localized content of the default locale last changed; null if never recorded */
                        sourceChangedAt: number | null;
                    };
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission pages.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    markPageTranslationCurrent: {
        parameters: {
            query: {
                expectedUpdatedAt: number;
                locale?: "de" | "en";
            };
            header?: never;
            path: {
                id: string;
                locale: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        id: string;
                        locales: {
                            [key: string]: {
                                /** @description the sourceChangedAt this locale was saved or confirmed on */
                                basedOn: number | null;
                                changedAt: number | null;
                                /** @description translated, and the default locale changed after it */
                                stale: boolean;
                                translated: boolean;
                            };
                        };
                        /** @description the default locale */
                        source: string;
                        /** @description when the localized content of the default locale last changed; null if never recorded */
                        sourceChangedAt: number | null;
                    };
                };
            };
            /** @description unknown locale, the default locale, or missing id, missing expectedUpdatedAt */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission pages.write */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description document or translation not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the stored updatedAt differs from expectedUpdatedAt */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    retryAnonymizeAuditUser: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    [key: string]: unknown;
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        _events: {
                            pipelines: {
                                attempts: number;
                                dead: boolean;
                                error: string | null;
                                event: string;
                                pipeline: string;
                                /** @enum {string} */
                                status: "done" | "error" | "pending" | "queued";
                            }[];
                            /** @enum {string} */
                            status: "done" | "error" | "pending" | "queued";
                        };
                        entries: number;
                    };
                };
            };
            /** @description no user id, or an id that is not a UUID */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the last password check is older than the window (`REAUTH_REQUIRED`) */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the user still exists */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the event could not be persisted */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    retryReassignRevisionAuthor: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    reassignTo?: string | {
                        id: string;
                        name?: string;
                    } | null;
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        _events: {
                            pipelines: {
                                attempts: number;
                                dead: boolean;
                                error: string | null;
                                event: string;
                                pipeline: string;
                                /** @enum {string} */
                                status: "done" | "error" | "pending" | "queued";
                            }[];
                            /** @enum {string} */
                            status: "done" | "error" | "pending" | "queued";
                        };
                        from: string;
                        revisions: number;
                        to: {
                            id: string;
                            name: string;
                        } | null;
                    };
                };
            };
            /** @description no user id, or the former author again */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission users.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description user not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the user still exists */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the event could not be persisted */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    retryReassignWorkflowActor: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    reassignTo?: string | {
                        id: string;
                        name?: string;
                    } | null;
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        from: string;
                        to: Record<string, never> | null;
                        workflow: number;
                    };
                };
            };
            /** @description no user id, or the former actor again */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission users.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description user not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the user still exists */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    listBlog: {
        parameters: {
            query?: {
                limit?: number;
                locale?: "de" | "en";
                offset?: number;
                sort?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok; x-kestrel-answers names the answer each audience receives */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["listBlog"] | components["schemas"]["listBlog.anonymous"];
                };
            };
            /** @description a sort by a field, or a search or filter over a field, the caller's grant does not name whole */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no field grant on blog for a caller without an identity or a configured role */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    createBlog: {
        parameters: {
            query?: {
                locale?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    blockAliases?: unknown | null;
                    body?: unknown | null;
                    days?: unknown | null;
                    doors?: string | null;
                    hours?: unknown | null;
                    /** @enum {string} */
                    locale?: "de" | "en";
                    period?: unknown | null;
                    seo?: unknown | null;
                    slug: string;
                    starts?: number | null;
                    /** @enum {string} */
                    status: "draft" | "finished" | "published";
                    title: string;
                    zone?: string | null;
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        _events: {
                            pipelines: {
                                attempts: number;
                                dead: boolean;
                                error: string | null;
                                event: string;
                                pipeline: string;
                                /** @enum {string} */
                                status: "done" | "error" | "pending" | "queued";
                            }[];
                            /** @enum {string} */
                            status: "done" | "error" | "pending" | "queued";
                        };
                        /** @description origin locale per field, only with fallback */
                        _locales?: {
                            [key: string]: string;
                        };
                        /** @description per locale: required localized fields present */
                        _translations?: {
                            [key: string]: boolean;
                        };
                        blockAliases?: unknown | null;
                        body?: unknown | null;
                        createdAt: number;
                        days?: unknown | null;
                        doors?: string | null;
                        hours?: unknown | null;
                        id: string;
                        period?: unknown | null;
                        seo?: unknown | null;
                        slug?: string | null;
                        starts?: number | null;
                        status?: ("draft" | "finished" | "published") | null;
                        title?: string | null;
                        updatedAt: number;
                        zone?: string | null;
                    };
                };
            };
            /** @description the path is reserved or starts with a locale code, or the written locale is published without a slug of its own */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission blog.write */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description another document holds the path */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the store is unavailable */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    readBlog: {
        parameters: {
            query?: {
                locale?: "de" | "en";
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok; x-kestrel-answers names the answer each audience receives */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["readBlog"] | components["schemas"]["readBlog.anonymous"];
                };
            };
            /** @description unknown locale */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no field grant on blog for a caller without an identity or a configured role */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    deleteBlog: {
        parameters: {
            query?: {
                locale?: string;
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        _events: {
                            pipelines: {
                                attempts: number;
                                dead: boolean;
                                error: string | null;
                                event: string;
                                pipeline: string;
                                /** @enum {string} */
                                status: "done" | "error" | "pending" | "queued";
                            }[];
                            /** @enum {string} */
                            status: "done" | "error" | "pending" | "queued";
                        };
                        ok: boolean;
                    };
                };
            };
            /** @description the path is reserved or starts with a locale code, or the written locale is published without a slug of its own */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission blog.delete */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description another document holds the path */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the store is unavailable */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    updateBlog: {
        parameters: {
            query: {
                expectedUpdatedAt: number;
                locale?: string;
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    blockAliases?: unknown | null;
                    body?: unknown | null;
                    days?: unknown | null;
                    doors?: string | null;
                    hours?: unknown | null;
                    /** @enum {string} */
                    locale?: "de" | "en";
                    period?: unknown | null;
                    seo?: unknown | null;
                    slug?: string | null;
                    starts?: number | null;
                    status?: ("draft" | "finished" | "published") | null;
                    title?: string | null;
                    zone?: string | null;
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        _events: {
                            pipelines: {
                                attempts: number;
                                dead: boolean;
                                error: string | null;
                                event: string;
                                pipeline: string;
                                /** @enum {string} */
                                status: "done" | "error" | "pending" | "queued";
                            }[];
                            /** @enum {string} */
                            status: "done" | "error" | "pending" | "queued";
                        };
                        /** @description origin locale per field, only with fallback */
                        _locales?: {
                            [key: string]: string;
                        };
                        /** @description per locale: required localized fields present */
                        _translations?: {
                            [key: string]: boolean;
                        };
                        blockAliases?: unknown | null;
                        body?: unknown | null;
                        createdAt: number;
                        days?: unknown | null;
                        doors?: string | null;
                        hours?: unknown | null;
                        id: string;
                        period?: unknown | null;
                        seo?: unknown | null;
                        slug?: string | null;
                        starts?: number | null;
                        status?: ("draft" | "finished" | "published") | null;
                        title?: string | null;
                        updatedAt: number;
                        zone?: string | null;
                    };
                };
            };
            /** @description the path is reserved or starts with a locale code, or the written locale is published without a slug of its own */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission blog.write */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description another document holds the path */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the store is unavailable */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    touchBlogPresence: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        present: string[];
                    };
                };
            };
            /** @description params.id longer than 200 characters */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no signed-in caller */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission blog.write */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    leaveBlogPresence: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        ok: boolean;
                    };
                };
            };
            /** @description params.id longer than 200 characters */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no signed-in caller */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission blog.write */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    deleteBlogTranslation: {
        parameters: {
            query: {
                expectedUpdatedAt: number;
                locale?: string;
            };
            header?: never;
            path: {
                id: string;
                locale: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        _events: {
                            pipelines: {
                                attempts: number;
                                dead: boolean;
                                error: string | null;
                                event: string;
                                pipeline: string;
                                /** @enum {string} */
                                status: "done" | "error" | "pending" | "queued";
                            }[];
                            /** @enum {string} */
                            status: "done" | "error" | "pending" | "queued";
                        };
                        /** @description origin locale per field, only with fallback */
                        _locales?: {
                            [key: string]: string;
                        };
                        /** @description per locale: required localized fields present */
                        _translations?: {
                            [key: string]: boolean;
                        };
                        blockAliases?: unknown | null;
                        body?: unknown | null;
                        createdAt: number;
                        days?: unknown | null;
                        doors?: string | null;
                        hours?: unknown | null;
                        id: string;
                        period?: unknown | null;
                        seo?: unknown | null;
                        slug?: string | null;
                        starts?: number | null;
                        status?: ("draft" | "finished" | "published") | null;
                        title?: string | null;
                        updatedAt: number;
                        zone?: string | null;
                    };
                };
            };
            /** @description the path is reserved or starts with a locale code, or the written locale is published without a slug of its own */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission blog.delete */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description document or translation not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description another document holds the path */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the store is unavailable */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    serveLlmsFullTxt: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description the file */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": string;
                };
            };
            /** @description no field grant on indexFile for a caller without an identity or a configured role */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no llms-full.txt has been exported */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the blob store could not be read */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    serveLlmsTxt: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description the file */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": string;
                };
            };
            /** @description no field grant on indexFile for a caller without an identity or a configured role */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no llms.txt has been exported */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the blob store could not be read */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    login: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    code?: string;
                    email?: string;
                    password: string;
                    username?: string;
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        _events: {
                            pipelines: {
                                attempts: number;
                                dead: boolean;
                                error: string | null;
                                event: string;
                                pipeline: string;
                                /** @enum {string} */
                                status: "done" | "error" | "pending" | "queued";
                            }[];
                            /** @enum {string} */
                            status: "done" | "error" | "pending" | "queued";
                        };
                        identity: {
                            claims: {
                                roles: string[];
                                username: string;
                            } & {
                                [key: string]: unknown;
                            };
                            id: string;
                        };
                        recoveryCodes?: string[];
                        token: string;
                    };
                };
            };
            /** @description an account name longer than 320 characters */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the code is wrong or used (`UNAUTHENTICATED`), a code is needed (`SECOND_FACTOR_REQUIRED`), or the account must set up a second factor first (`SECOND_FACTOR_SETUP_REQUIRED`) */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description too many wrong codes in a row; the factor, or for a known device the known devices' path, is locked for a while (`RATE_LIMITED`) */
            429: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the event could not be persisted */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    setupSecondFactor: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    email?: string;
                    enrollmentCode?: string;
                    password: string;
                    username?: string;
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        secret: string;
                        uri: string;
                    };
                };
            };
            /** @description an account name longer than 320 characters */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description invalid credentials */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the account needs the enrollment code a reset issued (`ENROLLMENT_CODE_REQUIRED`, `details.enrollmentCodeGiven` false when the body carried none) */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the account already has a second factor */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description too many requests */
            429: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    logout: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        _events: {
                            pipelines: {
                                attempts: number;
                                dead: boolean;
                                error: string | null;
                                event: string;
                                pipeline: string;
                                /** @enum {string} */
                                status: "done" | "error" | "pending" | "queued";
                            }[];
                            /** @enum {string} */
                            status: "done" | "error" | "pending" | "queued";
                        };
                        ok: boolean;
                    };
                };
            };
            /** @description invalid body */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description a state-changing request authenticated by the session cookie is not from the same origin */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the event could not be persisted */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    me: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        claims: {
                            roles: string[];
                            username: string;
                        } & {
                            [key: string]: unknown;
                        };
                        id: string;
                    };
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description a state-changing request authenticated by the session cookie is not from the same origin */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    confirmPassword: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    password: string;
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        ok: boolean;
                    };
                };
            };
            /** @description the password is missing or wrong */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description this account has no role */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description too many requests */
            429: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    changePassword: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    currentPassword: string;
                    newPassword: string;
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        _events: {
                            pipelines: {
                                attempts: number;
                                dead: boolean;
                                error: string | null;
                                event: string;
                                pipeline: string;
                                /** @enum {string} */
                                status: "done" | "error" | "pending" | "queued";
                            }[];
                            /** @enum {string} */
                            status: "done" | "error" | "pending" | "queued";
                        };
                        ok: boolean;
                    };
                };
            };
            /** @description wrong current password (`details.field` `current`), missing fields, or new one too short */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description this account has no role */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description too many requests */
            429: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the event could not be persisted */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    listOwnSessions: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        createdAt: number;
                        current: boolean;
                        id: string;
                        lastSeenAt: number | null;
                    }[];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description this account has no role */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    endOwnSession: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        current: boolean;
                        ok: boolean;
                    };
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description this account has no role */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the caller has no such session */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    endOtherSessions: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        ended: number;
                        ok: boolean;
                    };
                };
            };
            /** @description invalid body */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description this account has no role */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    listMedia: {
        parameters: {
            query?: {
                folder?: string;
                ids?: string;
                limit?: number;
                locale?: string;
                offset?: number;
                q?: string;
                recursive?: boolean;
                sort?: string;
                texts?: boolean;
                type?: "image" | "video" | "other";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok; x-kestrel-answers names the answer each audience receives */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["listMedia"] | components["schemas"]["listMedia.anonymous"];
                };
            };
            /** @description a sort by a field, or a search or filter over a field, the caller's grant does not name whole */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no identity and no ids (unless anonymousList is "all") */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no field grant on media for a caller without an identity or a configured role */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    uploadMedia: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "multipart/form-data": {
                    /** Format: binary */
                    file: string;
                    folder?: string;
                    /** @description origin (human|ai|mixed|unknown) or JSON of the provenance object, applied to every file; omitted means unknown */
                    provenance?: string;
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": ({
                        _events: {
                            pipelines: {
                                attempts: number;
                                dead: boolean;
                                error: string | null;
                                event: string;
                                pipeline: string;
                                /** @enum {string} */
                                status: "done" | "error" | "pending" | "queued";
                            }[];
                            /** @enum {string} */
                            status: "done" | "error" | "pending" | "queued";
                        };
                        alt: string | null;
                        contentType: string;
                        createdAt: number;
                        description: string | null;
                        filename: string;
                        folder: string;
                        height: number | null;
                        id: string;
                        /** @description the file's one public URL, <publicPath>/<id>/<name>; the name is fixed at upload, so renaming or moving the item never changes it */
                        path: string;
                        /** @description who made the file; anything but human is flagged on download (X-Content-Provenance); an upload without provenance is recorded as unknown */
                        provenance: {
                            at?: number;
                            model?: string;
                            /** @enum {string} */
                            origin: "human" | "ai" | "mixed" | "unknown";
                            tool?: string;
                        };
                        size: number;
                        /** @description the origin of each text in the answer's locale; null for a text without a recorded origin. Separate from provenance, which describes the file */
                        textOrigin: {
                            alt: {
                                /**
                                 * @description ai: generated and taken over unchanged; mixed: generated, then edited
                                 * @enum {string}
                                 */
                                kind: "ai" | "mixed";
                                model: string;
                                tool: string;
                            } | null;
                            description: {
                                /**
                                 * @description ai: generated and taken over unchanged; mixed: generated, then edited
                                 * @enum {string}
                                 */
                                kind: "ai" | "mixed";
                                model: string;
                                tool: string;
                            } | null;
                            title: {
                                /**
                                 * @description ai: generated and taken over unchanged; mixed: generated, then edited
                                 * @enum {string}
                                 */
                                kind: "ai" | "mixed";
                                model: string;
                                tool: string;
                            } | null;
                        };
                        title: string | null;
                        updatedAt: number;
                        width: number | null;
                    } | {
                        _events: {
                            pipelines: {
                                attempts: number;
                                dead: boolean;
                                error: string | null;
                                event: string;
                                pipeline: string;
                                /** @enum {string} */
                                status: "done" | "error" | "pending" | "queued";
                            }[];
                            /** @enum {string} */
                            status: "done" | "error" | "pending" | "queued";
                        };
                        errors: {
                            code: string;
                            /** @description the details of the error, when it has any */
                            details?: Record<string, never>;
                            filename: string;
                            message: string;
                            status: number;
                        }[];
                        /** @description the newly stored items only; an unchanged re-upload is in `items` but not here, and is not announced as an event */
                        ids: string[];
                        items: {
                            alt: string | null;
                            contentType: string;
                            createdAt: number;
                            description: string | null;
                            filename: string;
                            folder: string;
                            height: number | null;
                            id: string;
                            /** @description the file's one public URL, <publicPath>/<id>/<name>; the name is fixed at upload, so renaming or moving the item never changes it */
                            path: string;
                            /** @description who made the file; anything but human is flagged on download (X-Content-Provenance); an upload without provenance is recorded as unknown */
                            provenance: {
                                at?: number;
                                model?: string;
                                /** @enum {string} */
                                origin: "human" | "ai" | "mixed" | "unknown";
                                tool?: string;
                            };
                            size: number;
                            /** @description the origin of each text in the answer's locale; null for a text without a recorded origin. Separate from provenance, which describes the file */
                            textOrigin: {
                                alt: {
                                    /**
                                     * @description ai: generated and taken over unchanged; mixed: generated, then edited
                                     * @enum {string}
                                     */
                                    kind: "ai" | "mixed";
                                    model: string;
                                    tool: string;
                                } | null;
                                description: {
                                    /**
                                     * @description ai: generated and taken over unchanged; mixed: generated, then edited
                                     * @enum {string}
                                     */
                                    kind: "ai" | "mixed";
                                    model: string;
                                    tool: string;
                                } | null;
                                title: {
                                    /**
                                     * @description ai: generated and taken over unchanged; mixed: generated, then edited
                                     * @enum {string}
                                     */
                                    kind: "ai" | "mixed";
                                    model: string;
                                    tool: string;
                                } | null;
                            };
                            title: string | null;
                            updatedAt: number;
                            width: number | null;
                        }[];
                    }) | ({
                        alt: string | null;
                        contentType: string;
                        createdAt: number;
                        description: string | null;
                        filename: string;
                        folder: string;
                        height: number | null;
                        id: string;
                        /** @description the file's one public URL, <publicPath>/<id>/<name>; the name is fixed at upload, so renaming or moving the item never changes it */
                        path: string;
                        /** @description who made the file; anything but human is flagged on download (X-Content-Provenance); an upload without provenance is recorded as unknown */
                        provenance: {
                            at?: number;
                            model?: string;
                            /** @enum {string} */
                            origin: "human" | "ai" | "mixed" | "unknown";
                            tool?: string;
                        };
                        size: number;
                        /** @description the origin of each text in the answer's locale; null for a text without a recorded origin. Separate from provenance, which describes the file */
                        textOrigin: {
                            alt: {
                                /**
                                 * @description ai: generated and taken over unchanged; mixed: generated, then edited
                                 * @enum {string}
                                 */
                                kind: "ai" | "mixed";
                                model: string;
                                tool: string;
                            } | null;
                            description: {
                                /**
                                 * @description ai: generated and taken over unchanged; mixed: generated, then edited
                                 * @enum {string}
                                 */
                                kind: "ai" | "mixed";
                                model: string;
                                tool: string;
                            } | null;
                            title: {
                                /**
                                 * @description ai: generated and taken over unchanged; mixed: generated, then edited
                                 * @enum {string}
                                 */
                                kind: "ai" | "mixed";
                                model: string;
                                tool: string;
                            } | null;
                        };
                        title: string | null;
                        updatedAt: number;
                        width: number | null;
                    } | {
                        errors: {
                            code: string;
                            /** @description the details of the error, when it has any */
                            details?: Record<string, never>;
                            filename: string;
                            message: string;
                            status: number;
                        }[];
                        /** @description the newly stored items only; an unchanged re-upload is in `items` but not here, and is not announced as an event */
                        ids: string[];
                        items: {
                            alt: string | null;
                            contentType: string;
                            createdAt: number;
                            description: string | null;
                            filename: string;
                            folder: string;
                            height: number | null;
                            id: string;
                            /** @description the file's one public URL, <publicPath>/<id>/<name>; the name is fixed at upload, so renaming or moving the item never changes it */
                            path: string;
                            /** @description who made the file; anything but human is flagged on download (X-Content-Provenance); an upload without provenance is recorded as unknown */
                            provenance: {
                                at?: number;
                                model?: string;
                                /** @enum {string} */
                                origin: "human" | "ai" | "mixed" | "unknown";
                                tool?: string;
                            };
                            size: number;
                            /** @description the origin of each text in the answer's locale; null for a text without a recorded origin. Separate from provenance, which describes the file */
                            textOrigin: {
                                alt: {
                                    /**
                                     * @description ai: generated and taken over unchanged; mixed: generated, then edited
                                     * @enum {string}
                                     */
                                    kind: "ai" | "mixed";
                                    model: string;
                                    tool: string;
                                } | null;
                                description: {
                                    /**
                                     * @description ai: generated and taken over unchanged; mixed: generated, then edited
                                     * @enum {string}
                                     */
                                    kind: "ai" | "mixed";
                                    model: string;
                                    tool: string;
                                } | null;
                                title: {
                                    /**
                                     * @description ai: generated and taken over unchanged; mixed: generated, then edited
                                     * @enum {string}
                                     */
                                    kind: "ai" | "mixed";
                                    model: string;
                                    tool: string;
                                } | null;
                            };
                            title: string | null;
                            updatedAt: number;
                            width: number | null;
                        }[];
                    });
                };
            };
            /** @description no file, invalid folder/provenance, or an image with more pixels than maxPixels (`details.reason` `too-many-pixels` with `width`, `height` and `maxPixels`) (per-file for a multi-file request) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission media.write */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the folder already has a file with that name, `details.field: "location"` (per-file for a multi-file request); the same bytes again are idempotent, not a conflict */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description file exceeds maxBytes (per-file for a multi-file request) */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description type not allowed, or an image whose metadata cannot be removed while stripImageMetadata is on and unstrippableImages is "reject" (per-file for a multi-file request) */
            415: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the event could not be persisted */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    getMedia: {
        parameters: {
            query?: {
                locale?: string;
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok; x-kestrel-answers names the answer each audience receives */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["getMedia"] | components["schemas"]["getMedia.anonymous"];
                };
            };
            /** @description unknown locale */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no field grant on media for a caller without an identity or a configured role */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    deleteMedia: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        _events: {
                            pipelines: {
                                attempts: number;
                                dead: boolean;
                                error: string | null;
                                event: string;
                                pipeline: string;
                                /** @enum {string} */
                                status: "done" | "error" | "pending" | "queued";
                            }[];
                            /** @enum {string} */
                            status: "done" | "error" | "pending" | "queued";
                        };
                        ok: boolean;
                    };
                };
            };
            /** @description missing id */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission media.delete */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description still referenced */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the event could not be persisted */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    updateMedia: {
        parameters: {
            query?: {
                locale?: string;
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    alt?: string | null;
                    description?: string | null;
                    filename?: string;
                    folder?: string;
                    locale?: string;
                    /** @description who made the file; anything but human is flagged on download (X-Content-Provenance); an upload without provenance is recorded as unknown */
                    provenance?: {
                        at?: number;
                        model?: string;
                        /** @enum {string} */
                        origin: "human" | "ai" | "mixed" | "unknown";
                        tool?: string;
                    };
                    /** @description the origin of a text sent in the same change, for locale; a text changed without one loses its stored origin */
                    textOrigin?: {
                        alt?: {
                            /**
                             * @description ai: generated and taken over unchanged; mixed: generated, then edited
                             * @enum {string}
                             */
                            kind: "ai" | "mixed";
                            model: string;
                            tool: string;
                        } | null;
                        description?: {
                            /**
                             * @description ai: generated and taken over unchanged; mixed: generated, then edited
                             * @enum {string}
                             */
                            kind: "ai" | "mixed";
                            model: string;
                            tool: string;
                        } | null;
                        title?: {
                            /**
                             * @description ai: generated and taken over unchanged; mixed: generated, then edited
                             * @enum {string}
                             */
                            kind: "ai" | "mixed";
                            model: string;
                            tool: string;
                        } | null;
                    };
                    title?: string | null;
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        _events: {
                            pipelines: {
                                attempts: number;
                                dead: boolean;
                                error: string | null;
                                event: string;
                                pipeline: string;
                                /** @enum {string} */
                                status: "done" | "error" | "pending" | "queued";
                            }[];
                            /** @enum {string} */
                            status: "done" | "error" | "pending" | "queued";
                        };
                        alt: string | null;
                        contentType: string;
                        createdAt: number;
                        description: string | null;
                        filename: string;
                        folder: string;
                        height: number | null;
                        id: string;
                        /** @description the file's one public URL, <publicPath>/<id>/<name>; the name is fixed at upload, so renaming or moving the item never changes it */
                        path: string;
                        /** @description who made the file; anything but human is flagged on download (X-Content-Provenance); an upload without provenance is recorded as unknown */
                        provenance: {
                            at?: number;
                            model?: string;
                            /** @enum {string} */
                            origin: "human" | "ai" | "mixed" | "unknown";
                            tool?: string;
                        };
                        size: number;
                        /** @description the origin of each text in the answer's locale; null for a text without a recorded origin. Separate from provenance, which describes the file */
                        textOrigin: {
                            alt: {
                                /**
                                 * @description ai: generated and taken over unchanged; mixed: generated, then edited
                                 * @enum {string}
                                 */
                                kind: "ai" | "mixed";
                                model: string;
                                tool: string;
                            } | null;
                            description: {
                                /**
                                 * @description ai: generated and taken over unchanged; mixed: generated, then edited
                                 * @enum {string}
                                 */
                                kind: "ai" | "mixed";
                                model: string;
                                tool: string;
                            } | null;
                            title: {
                                /**
                                 * @description ai: generated and taken over unchanged; mixed: generated, then edited
                                 * @enum {string}
                                 */
                                kind: "ai" | "mixed";
                                model: string;
                                tool: string;
                            } | null;
                        };
                        title: string | null;
                        updatedAt: number;
                        width: number | null;
                    };
                };
            };
            /** @description invalid name, folder, text (texts are plain text, max 2000 chars) or text origin (kind ai or mixed, tool and model of 1 to 200 characters, only for a text sent in the same change) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission media.write */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the folder already has a file with that name, `details.field: "location"` */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the event could not be persisted */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    serveMediaFile: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
                name: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description the file */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": string;
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no field grant on mediaFile for a caller without an identity or a configured role */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not found, not ready, or not the name the file was uploaded under */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    downloadMedia: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description the file */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": string;
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no field grant on mediaFile for a caller without an identity or a configured role */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    replaceMedia: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "multipart/form-data": {
                    /** Format: binary */
                    file: string;
                    /** @description origin (human|ai|mixed|unknown) or JSON of the provenance object describing the new file; omitted means unknown */
                    provenance?: string;
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        _events: {
                            pipelines: {
                                attempts: number;
                                dead: boolean;
                                error: string | null;
                                event: string;
                                pipeline: string;
                                /** @enum {string} */
                                status: "done" | "error" | "pending" | "queued";
                            }[];
                            /** @enum {string} */
                            status: "done" | "error" | "pending" | "queued";
                        };
                        alt: string | null;
                        contentType: string;
                        createdAt: number;
                        description: string | null;
                        filename: string;
                        folder: string;
                        height: number | null;
                        id: string;
                        /** @description the file's one public URL, <publicPath>/<id>/<name>; the name is fixed at upload, so renaming or moving the item never changes it */
                        path: string;
                        /** @description who made the file; anything but human is flagged on download (X-Content-Provenance); an upload without provenance is recorded as unknown */
                        provenance: {
                            at?: number;
                            model?: string;
                            /** @enum {string} */
                            origin: "human" | "ai" | "mixed" | "unknown";
                            tool?: string;
                        };
                        size: number;
                        /** @description the origin of each text in the answer's locale; null for a text without a recorded origin. Separate from provenance, which describes the file */
                        textOrigin: {
                            alt: {
                                /**
                                 * @description ai: generated and taken over unchanged; mixed: generated, then edited
                                 * @enum {string}
                                 */
                                kind: "ai" | "mixed";
                                model: string;
                                tool: string;
                            } | null;
                            description: {
                                /**
                                 * @description ai: generated and taken over unchanged; mixed: generated, then edited
                                 * @enum {string}
                                 */
                                kind: "ai" | "mixed";
                                model: string;
                                tool: string;
                            } | null;
                            title: {
                                /**
                                 * @description ai: generated and taken over unchanged; mixed: generated, then edited
                                 * @enum {string}
                                 */
                                kind: "ai" | "mixed";
                                model: string;
                                tool: string;
                            } | null;
                        };
                        title: string | null;
                        updatedAt: number;
                        width: number | null;
                    } | {
                        alt: string | null;
                        contentType: string;
                        createdAt: number;
                        description: string | null;
                        filename: string;
                        folder: string;
                        height: number | null;
                        id: string;
                        /** @description the file's one public URL, <publicPath>/<id>/<name>; the name is fixed at upload, so renaming or moving the item never changes it */
                        path: string;
                        /** @description who made the file; anything but human is flagged on download (X-Content-Provenance); an upload without provenance is recorded as unknown */
                        provenance: {
                            at?: number;
                            model?: string;
                            /** @enum {string} */
                            origin: "human" | "ai" | "mixed" | "unknown";
                            tool?: string;
                        };
                        size: number;
                        /** @description the origin of each text in the answer's locale; null for a text without a recorded origin. Separate from provenance, which describes the file */
                        textOrigin: {
                            alt: {
                                /**
                                 * @description ai: generated and taken over unchanged; mixed: generated, then edited
                                 * @enum {string}
                                 */
                                kind: "ai" | "mixed";
                                model: string;
                                tool: string;
                            } | null;
                            description: {
                                /**
                                 * @description ai: generated and taken over unchanged; mixed: generated, then edited
                                 * @enum {string}
                                 */
                                kind: "ai" | "mixed";
                                model: string;
                                tool: string;
                            } | null;
                            title: {
                                /**
                                 * @description ai: generated and taken over unchanged; mixed: generated, then edited
                                 * @enum {string}
                                 */
                                kind: "ai" | "mixed";
                                model: string;
                                tool: string;
                            } | null;
                        };
                        title: string | null;
                        updatedAt: number;
                        width: number | null;
                    };
                };
            };
            /** @description not exactly one file, an invalid provenance, or an image with more pixels than maxPixels (`details.reason` `too-many-pixels`) */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission media.write */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not found or not ready */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description replaceOriginals is off (`details.reason` `replace-disabled`), the item is being replaced by another request (`details.reason` `replace-in-progress`), or the item changed while it was replaced */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description file exceeds maxBytes */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description type not allowed, an image whose metadata cannot be removed while stripImageMetadata is on and unstrippableImages is "reject", or a file that is not published as the type of the stored one (`details.reason` `type-mismatch`, `details.expected` the type) */
            415: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the event could not be persisted */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    setMediaFraming: {
        parameters: {
            query?: {
                locale?: string;
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @description manual crops keyed by reduced ratio, e.g. "16:9" */
                    crops?: {
                        [key: string]: {
                            h: number;
                            w: number;
                            x: number;
                            y: number;
                        };
                    };
                    focus?: {
                        h: number;
                        w: number;
                        x: number;
                        y: number;
                    } | null;
                };
            };
        };
        responses: {
            /** @description ok; x-kestrel-answers names the answer each audience receives */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["setMediaFraming"] | components["schemas"]["setMediaFraming.anonymous"];
                };
            };
            /** @description unknown locale */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no field grant on media for a caller without an identity or a configured role */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    serveImageVariant: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                file: string;
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description the file */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": string;
                };
            };
            /** @description missing id or file */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no field grant on mediaFile for a caller without an identity or a configured role */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description media item not found, not ready or hidden, or the file is neither a current nor a retired size */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    listMediaFolders: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        count: number;
                        folder: string;
                    }[];
                };
            };
            /** @description no identity (unless anonymousList is "all") */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description with an authz module, no listPermission */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    createMediaFolder: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    path: string;
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        count: number;
                        folder: string;
                    };
                };
            };
            /** @description missing or invalid path */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission media.write */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    deleteMediaFolder: {
        parameters: {
            query?: {
                recursive?: boolean;
            };
            header?: never;
            path: {
                /** @description rest of the path, may contain slashes */
                path: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        _events: {
                            pipelines: {
                                attempts: number;
                                dead: boolean;
                                error: string | null;
                                event: string;
                                pipeline: string;
                                /** @enum {string} */
                                status: "done" | "error" | "pending" | "queued";
                            }[];
                            /** @enum {string} */
                            status: "done" | "error" | "pending" | "queued";
                        };
                        ids: string[];
                        ok: boolean;
                        removed: number;
                    };
                };
            };
            /** @description invalid path */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission media.delete */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description folder not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description folder not empty or still referenced */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the event could not be persisted */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    renameMediaFolder: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description rest of the path, may contain slashes */
                path: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    path: string;
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        folder: string;
                        moved: number;
                    };
                };
            };
            /** @description missing or invalid path */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission media.write */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description folder not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description target folder already exists (`details.reason` `exists`), or the target lies inside the folder (`into-itself`); `details.field` is `path` */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    listMediaTrash: {
        parameters: {
            query?: {
                limit?: number;
                locale?: string;
                offset?: number;
                q?: string;
                texts?: boolean;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: {
                            alt: string | null;
                            contentType: string;
                            createdAt: number;
                            description: string | null;
                            /** @description trashedAt plus trashRetentionDays; from then on media.selectExpiredTrash selects the item */
                            expiresAt: number;
                            filename: string;
                            /** @description the folder the item is restored to */
                            folder: string;
                            height: number | null;
                            id: string;
                            /** @description a trashed item has no public URL until it is restored */
                            path: null;
                            /** @description who made the file; anything but human is flagged on download (X-Content-Provenance); an upload without provenance is recorded as unknown */
                            provenance: {
                                at?: number;
                                model?: string;
                                /** @enum {string} */
                                origin: "human" | "ai" | "mixed" | "unknown";
                                tool?: string;
                            };
                            size: number;
                            /** @description the origin of each text in the answer's locale; null for a text without a recorded origin. Separate from provenance, which describes the file */
                            textOrigin: {
                                alt: {
                                    /**
                                     * @description ai: generated and taken over unchanged; mixed: generated, then edited
                                     * @enum {string}
                                     */
                                    kind: "ai" | "mixed";
                                    model: string;
                                    tool: string;
                                } | null;
                                description: {
                                    /**
                                     * @description ai: generated and taken over unchanged; mixed: generated, then edited
                                     * @enum {string}
                                     */
                                    kind: "ai" | "mixed";
                                    model: string;
                                    tool: string;
                                } | null;
                                title: {
                                    /**
                                     * @description ai: generated and taken over unchanged; mixed: generated, then edited
                                     * @enum {string}
                                     */
                                    kind: "ai" | "mixed";
                                    model: string;
                                    tool: string;
                                } | null;
                            };
                            title: string | null;
                            trashedAt: number;
                            updatedAt: number;
                            width: number | null;
                        }[];
                        total: number;
                    };
                };
            };
            /** @description unknown locale or limit above maxLimit */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission media.write */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    trashMedia: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    ids: string[];
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        _events: {
                            pipelines: {
                                attempts: number;
                                dead: boolean;
                                error: string | null;
                                event: string;
                                pipeline: string;
                                /** @enum {string} */
                                status: "done" | "error" | "pending" | "queued";
                            }[];
                            /** @enum {string} */
                            status: "done" | "error" | "pending" | "queued";
                        };
                        /** @description ids in ids whose public copy could not be removed (media.trash) or written (media.restore); they are in the target state, a repeated step finishes the copy, and the error is logged. Absent when none */
                        copyFailed?: {
                            id: string;
                            message: string;
                        }[];
                        /** @description ids whose move could not be made, with the store's message; each stays in the state it was in and is not in ids. When no id reached the target state and one failed, the step answers with the error instead. Absent when none */
                        failed?: {
                            id: string;
                            message: string;
                        }[];
                        /** @description every id that is in the target state after the step, whether the step moved it or found it there */
                        ids: string[];
                        skipped: {
                            id: string;
                            /** @description not_found or not_trashed from media-default; an earlier step of a purge may add its own, such as referenced */
                            reason: string;
                        }[];
                        /** @description per id in ids, the item's trash version after the step; it rises by one with every move into or out of the trash, which lets a later step tell which of two overlapping moves came last */
                        trashVersions: {
                            [key: string]: number;
                        };
                        /** @description the ids in ids that were already in the target state before the step; they are handed on in ids, so a repeated step reaches every later step again */
                        unchanged: string[];
                    };
                };
            };
            /** @description no ids or more than 200 */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission media.delete */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the event could not be persisted */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    emptyMediaTrash: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    ids?: string[];
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        _events: {
                            pipelines: {
                                attempts: number;
                                dead: boolean;
                                error: string | null;
                                event: string;
                                pipeline: string;
                                /** @enum {string} */
                                status: "done" | "error" | "pending" | "queued";
                            }[];
                            /** @enum {string} */
                            status: "done" | "error" | "pending" | "queued";
                        };
                        /** @description the ids the step acted on or selected */
                        ids: string[];
                        skipped: {
                            id: string;
                            /** @description not_found or not_trashed from media-default; an earlier step of a purge may add its own, such as referenced */
                            reason: string;
                        }[];
                    };
                };
            };
            /** @description no ids selected and no body.ids, or more than 200 body.ids */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission media.delete */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the event could not be persisted */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    trashMediaFolder: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description rest of the path, may contain slashes */
                path: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        _events: {
                            pipelines: {
                                attempts: number;
                                dead: boolean;
                                error: string | null;
                                event: string;
                                pipeline: string;
                                /** @enum {string} */
                                status: "done" | "error" | "pending" | "queued";
                            }[];
                            /** @enum {string} */
                            status: "done" | "error" | "pending" | "queued";
                        };
                        /** @description ids in ids whose public copy could not be removed (media.trash) or written (media.restore); they are in the target state, a repeated step finishes the copy, and the error is logged. Absent when none */
                        copyFailed?: {
                            id: string;
                            message: string;
                        }[];
                        /** @description ids whose move could not be made, with the store's message; each stays in the state it was in and is not in ids. When no id reached the target state and one failed, the step answers with the error instead. Absent when none */
                        failed?: {
                            id: string;
                            message: string;
                        }[];
                        ids: string[];
                        path: string;
                        /** @description per id in ids, the item's trash version after the step; it rises by one with every move into or out of the trash, which lets a later step tell which of two overlapping moves came last */
                        trashVersions: {
                            [key: string]: number;
                        };
                        unchanged: string[];
                    };
                };
            };
            /** @description missing or invalid path */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission media.delete */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description neither a folder nor a trashed item at this path */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the event could not be persisted */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    purgeMedia: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    ids: string[];
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        _events: {
                            pipelines: {
                                attempts: number;
                                dead: boolean;
                                error: string | null;
                                event: string;
                                pipeline: string;
                                /** @enum {string} */
                                status: "done" | "error" | "pending" | "queued";
                            }[];
                            /** @enum {string} */
                            status: "done" | "error" | "pending" | "queued";
                        };
                        /** @description the ids the step acted on or selected */
                        ids: string[];
                        skipped: {
                            id: string;
                            /** @description not_found or not_trashed from media-default; an earlier step of a purge may add its own, such as referenced */
                            reason: string;
                        }[];
                    };
                };
            };
            /** @description no ids selected and no body.ids, or more than 200 body.ids */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission media.delete */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the event could not be persisted */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    restoreMedia: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    ids: string[];
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        _events: {
                            pipelines: {
                                attempts: number;
                                dead: boolean;
                                error: string | null;
                                event: string;
                                pipeline: string;
                                /** @enum {string} */
                                status: "done" | "error" | "pending" | "queued";
                            }[];
                            /** @enum {string} */
                            status: "done" | "error" | "pending" | "queued";
                        };
                        /** @description ids in ids whose public copy could not be removed (media.trash) or written (media.restore); they are in the target state, a repeated step finishes the copy, and the error is logged. Absent when none */
                        copyFailed?: {
                            id: string;
                            message: string;
                        }[];
                        /** @description ids whose move could not be made, with the store's message; each stays in the state it was in and is not in ids. When no id reached the target state and one failed, the step answers with the error instead. Absent when none */
                        failed?: {
                            id: string;
                            message: string;
                        }[];
                        /** @description every id that is in the target state after the step, whether the step moved it or found it there */
                        ids: string[];
                        /** @description restored items whose display name was taken and that came back as <stem>-<n>.<ext>; key and path are unchanged */
                        renamed: {
                            from: string;
                            id: string;
                            to: string;
                        }[];
                        skipped: {
                            id: string;
                            /** @description not_found or not_trashed from media-default; an earlier step of a purge may add its own, such as referenced */
                            reason: string;
                        }[];
                        /** @description per id in ids, the item's trash version after the step; it rises by one with every move into or out of the trash, which lets a later step tell which of two overlapping moves came last */
                        trashVersions: {
                            [key: string]: number;
                        };
                        /** @description the ids in ids that were already in the target state before the step; they are handed on in ids, so a repeated step reaches every later step again */
                        unchanged: string[];
                    };
                };
            };
            /** @description no ids or more than 200 */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission media.write */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the event could not be persisted */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    listPages: {
        parameters: {
            query?: {
                limit?: number;
                locale?: "de" | "en";
                offset?: number;
                sort?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok; x-kestrel-answers names the answer each audience receives */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["listPages"] | components["schemas"]["listPages.anonymous"];
                };
            };
            /** @description a sort by a field, or a search or filter over a field, the caller's grant does not name whole */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no field grant on pages for a caller without an identity or a configured role */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    createPage: {
        parameters: {
            query?: {
                locale?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    accent?: string | null;
                    blockAliases?: unknown | null;
                    body?: unknown | null;
                    layout?: string | null;
                    /** @enum {string} */
                    locale?: "de" | "en";
                    parent?: string | null;
                    seo?: unknown | null;
                    shareImage?: string | null;
                    slug: string;
                    /** @enum {string} */
                    status: "draft" | "finished" | "published";
                    title: string;
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        _events: {
                            pipelines: {
                                attempts: number;
                                dead: boolean;
                                error: string | null;
                                event: string;
                                pipeline: string;
                                /** @enum {string} */
                                status: "done" | "error" | "pending" | "queued";
                            }[];
                            /** @enum {string} */
                            status: "done" | "error" | "pending" | "queued";
                        };
                        /** @description origin locale per field, only with fallback */
                        _locales?: {
                            [key: string]: string;
                        };
                        /** @description per locale: required localized fields present */
                        _translations?: {
                            [key: string]: boolean;
                        };
                        accent?: string | null;
                        blockAliases?: unknown | null;
                        body?: unknown | null;
                        createdAt: number;
                        id: string;
                        layout?: string | null;
                        parent?: string | null;
                        seo?: unknown | null;
                        shareImage?: string | null;
                        slug?: string | null;
                        status?: ("draft" | "finished" | "published") | null;
                        title?: string | null;
                        updatedAt: number;
                    };
                };
            };
            /** @description the path is reserved or starts with a locale code, or the written locale is published without a slug of its own */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission pages.write */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description another document holds the path */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the store is unavailable */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    readPage: {
        parameters: {
            query?: {
                locale?: "de" | "en";
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok; x-kestrel-answers names the answer each audience receives */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["readPage"] | components["schemas"]["readPage.anonymous"];
                };
            };
            /** @description unknown locale */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no field grant on pages for a caller without an identity or a configured role */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    deletePage: {
        parameters: {
            query?: {
                locale?: string;
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        _events: {
                            pipelines: {
                                attempts: number;
                                dead: boolean;
                                error: string | null;
                                event: string;
                                pipeline: string;
                                /** @enum {string} */
                                status: "done" | "error" | "pending" | "queued";
                            }[];
                            /** @enum {string} */
                            status: "done" | "error" | "pending" | "queued";
                        };
                        ok: boolean;
                    };
                };
            };
            /** @description the path is reserved or starts with a locale code, or the written locale is published without a slug of its own */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission pages.delete */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description another document holds the path */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the store is unavailable */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    updatePage: {
        parameters: {
            query: {
                expectedUpdatedAt: number;
                locale?: string;
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    accent?: string | null;
                    blockAliases?: unknown | null;
                    body?: unknown | null;
                    layout?: string | null;
                    /** @enum {string} */
                    locale?: "de" | "en";
                    parent?: string | null;
                    seo?: unknown | null;
                    shareImage?: string | null;
                    slug?: string | null;
                    status?: ("draft" | "finished" | "published") | null;
                    title?: string | null;
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        _events: {
                            pipelines: {
                                attempts: number;
                                dead: boolean;
                                error: string | null;
                                event: string;
                                pipeline: string;
                                /** @enum {string} */
                                status: "done" | "error" | "pending" | "queued";
                            }[];
                            /** @enum {string} */
                            status: "done" | "error" | "pending" | "queued";
                        };
                        /** @description origin locale per field, only with fallback */
                        _locales?: {
                            [key: string]: string;
                        };
                        /** @description per locale: required localized fields present */
                        _translations?: {
                            [key: string]: boolean;
                        };
                        accent?: string | null;
                        blockAliases?: unknown | null;
                        body?: unknown | null;
                        createdAt: number;
                        id: string;
                        layout?: string | null;
                        parent?: string | null;
                        seo?: unknown | null;
                        shareImage?: string | null;
                        slug?: string | null;
                        status?: ("draft" | "finished" | "published") | null;
                        title?: string | null;
                        updatedAt: number;
                    };
                };
            };
            /** @description the path is reserved or starts with a locale code, or the written locale is published without a slug of its own */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission pages.write */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description another document holds the path */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the store is unavailable */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    touchPagePresence: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        present: string[];
                    };
                };
            };
            /** @description params.id longer than 200 characters */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no signed-in caller */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission pages.write */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    leavePagePresence: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        ok: boolean;
                    };
                };
            };
            /** @description params.id longer than 200 characters */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no signed-in caller */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission pages.write */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    deletePageTranslation: {
        parameters: {
            query: {
                expectedUpdatedAt: number;
                locale?: string;
            };
            header?: never;
            path: {
                id: string;
                locale: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        _events: {
                            pipelines: {
                                attempts: number;
                                dead: boolean;
                                error: string | null;
                                event: string;
                                pipeline: string;
                                /** @enum {string} */
                                status: "done" | "error" | "pending" | "queued";
                            }[];
                            /** @enum {string} */
                            status: "done" | "error" | "pending" | "queued";
                        };
                        /** @description origin locale per field, only with fallback */
                        _locales?: {
                            [key: string]: string;
                        };
                        /** @description per locale: required localized fields present */
                        _translations?: {
                            [key: string]: boolean;
                        };
                        accent?: string | null;
                        blockAliases?: unknown | null;
                        body?: unknown | null;
                        createdAt: number;
                        id: string;
                        layout?: string | null;
                        parent?: string | null;
                        seo?: unknown | null;
                        shareImage?: string | null;
                        slug?: string | null;
                        status?: ("draft" | "finished" | "published") | null;
                        title?: string | null;
                        updatedAt: number;
                    };
                };
            };
            /** @description the path is reserved or starts with a locale code, or the written locale is published without a slug of its own */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission pages.delete */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description document or translation not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description another document holds the path */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the store is unavailable */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    getRedirects: {
        parameters: {
            query?: {
                locale?: "de" | "en";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok; x-kestrel-answers names the answer each audience receives */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["getRedirects"] | components["schemas"]["getRedirects.anonymous"];
                };
            };
            /** @description unknown locale */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no field grant on redirects for a caller without an identity or a configured role */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    setRedirects: {
        parameters: {
            query: {
                expectedUpdatedAt: number;
                locale?: "de" | "en";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    rules?: unknown | null;
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        _events: {
                            pipelines: {
                                attempts: number;
                                dead: boolean;
                                error: string | null;
                                event: string;
                                pipeline: string;
                                /** @enum {string} */
                                status: "done" | "error" | "pending" | "queued";
                            }[];
                            /** @enum {string} */
                            status: "done" | "error" | "pending" | "queued";
                        };
                        /** @description origin locale per field, only with fallback */
                        _locales?: {
                            [key: string]: string;
                        };
                        /** @description per locale: required localized fields present */
                        _translations?: {
                            [key: string]: boolean;
                        };
                        createdAt: number;
                        id: string;
                        redirects: {
                            rules: number;
                            skipped: string[];
                            skippedRules: {
                                /** @enum {string} */
                                field?: "from" | "to" | "status";
                                path?: string;
                                /** @enum {string} */
                                reason: "blank" | "too-long" | "scheme-or-host" | "query-or-fragment" | "control-characters" | "backslash" | "dot-segments" | "adjacent-double-wildcards" | "too-many-wildcards" | "reserved-path" | "protocol-relative" | "unsupported-scheme" | "invalid-url" | "embedded-credentials" | "placeholder-in-host" | "placeholder-out-of-range" | "placeholder-syntax" | "automatic-redirect-loop" | "redirect-loop" | "invalid-status" | "not-a-list" | "too-many-rules" | "too-complex";
                                row: number;
                            }[];
                        };
                        rules?: unknown | null;
                        updatedAt: number;
                    };
                };
            };
            /** @description validation failed, missing expectedUpdatedAt */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission redirects.write */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description expectedUpdatedAt is stale (details.reason "stale", details.updatedAt) */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the event could not be persisted */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    renderRedirects: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok; x-kestrel-answers names the answer each audience receives */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["renderRedirects"] | components["schemas"]["renderRedirects.anonymous"];
                };
            };
            /** @description no field grant on redirectRules for a caller without an identity or a configured role */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    touchRedirectsPresence: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        present: string[];
                    };
                };
            };
            /** @description params.id longer than 200 characters */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no signed-in caller */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission redirects.write */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    leaveRedirectsPresence: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        ok: boolean;
                    };
                };
            };
            /** @description params.id longer than 200 characters */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no signed-in caller */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission redirects.write */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    serveRobotsTxt: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description the file */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": string;
                };
            };
            /** @description no field grant on indexFile for a caller without an identity or a configured role */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no robots.txt has been exported */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the blob store could not be read */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    resolveBlog: {
        parameters: {
            query?: {
                locale?: string;
            };
            header?: never;
            path: {
                /** @description rest of the path, may contain slashes */
                path: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok; x-kestrel-answers names the answer each audience receives */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["resolveBlog"] | components["schemas"]["resolveBlog.anonymous"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no field grant on blog for a caller without an identity or a configured role */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no page at this path */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    getSettings: {
        parameters: {
            query?: {
                locale?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok; x-kestrel-answers names the answer each audience receives */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["getSettings"] | components["schemas"]["getSettings.anonymous"];
                };
            };
            /** @description unknown locale */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no field grant on settings for a caller without an identity or a configured role */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    setSettings: {
        parameters: {
            query: {
                expectedUpdatedAt: number;
                locale?: "de" | "en";
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    description?: string | null;
                    /** @enum {string} */
                    locale?: "de" | "en";
                    mounts: unknown;
                    navigation?: unknown | null;
                    title: string;
                    titlePosition?: ("suffix" | "prefix") | null;
                    titleSeparator?: string | null;
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        _events: {
                            pipelines: {
                                attempts: number;
                                dead: boolean;
                                error: string | null;
                                event: string;
                                pipeline: string;
                                /** @enum {string} */
                                status: "done" | "error" | "pending" | "queued";
                            }[];
                            /** @enum {string} */
                            status: "done" | "error" | "pending" | "queued";
                        };
                        /** @description origin locale per field, only with fallback */
                        _locales?: {
                            [key: string]: string;
                        };
                        /** @description per locale: required localized fields present */
                        _translations?: {
                            [key: string]: boolean;
                        };
                        createdAt: number;
                        description?: string | null;
                        id: string;
                        mounts?: unknown | null;
                        navigation?: unknown | null;
                        title?: string | null;
                        titlePosition?: ("suffix" | "prefix") | null;
                        titleSeparator?: string | null;
                        updatedAt: number;
                    };
                };
            };
            /** @description an invalid assignment, or a change moving more than maxCascade paths */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission settings.write */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description a moved document's path is taken */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the store is unavailable */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    touchSettingsPresence: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        present: string[];
                    };
                };
            };
            /** @description params.id longer than 200 characters */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no signed-in caller */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission settings.write */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    leaveSettingsPresence: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        ok: boolean;
                    };
                };
            };
            /** @description params.id longer than 200 characters */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no signed-in caller */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission settings.write */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    resolvePage: {
        parameters: {
            query?: {
                locale?: string;
            };
            header?: never;
            path: {
                /** @description rest of the path, may contain slashes */
                path: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok; x-kestrel-answers names the answer each audience receives */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["resolvePage"] | components["schemas"]["resolvePage.anonymous"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no field grant on pages for a caller without an identity or a configured role */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no page at this path */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    serveSitemapXml: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description the file */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": string;
                };
            };
            /** @description no field grant on indexFile for a caller without an identity or a configured role */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description no sitemap.xml has been exported */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the blob store could not be read */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    listUsers: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        active: boolean;
                        createdAt: number;
                        id: string;
                        roles: string[];
                        username: string;
                    }[];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission users.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    createUser: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    password: string;
                    roles?: string[];
                    username: string;
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        _events: {
                            pipelines: {
                                attempts: number;
                                dead: boolean;
                                error: string | null;
                                event: string;
                                pipeline: string;
                                /** @enum {string} */
                                status: "done" | "error" | "pending" | "queued";
                            }[];
                            /** @enum {string} */
                            status: "done" | "error" | "pending" | "queued";
                        };
                        active: boolean;
                        createdAt: number;
                        id: string;
                        roles: string[];
                        username: string;
                    };
                };
            };
            /** @description invalid input */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the last password check is older than the window (`REAUTH_REQUIRED`) */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description another user holds the username, trimmed, in NFC and ignoring letter case (`details.field` `username`) */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the event could not be persisted */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    getUser: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        active: boolean;
                        createdAt: number;
                        id: string;
                        roles: string[];
                        username: string;
                    };
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission users.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description user not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    deleteUser: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    reassignTo?: string | null;
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        _events: {
                            pipelines: {
                                attempts: number;
                                dead: boolean;
                                error: string | null;
                                event: string;
                                pipeline: string;
                                /** @enum {string} */
                                status: "done" | "error" | "pending" | "queued";
                            }[];
                            /** @enum {string} */
                            status: "done" | "error" | "pending" | "queued";
                        };
                        ok: boolean;
                        reassignTo: {
                            id: string;
                            name: string;
                        } | null;
                        username: string;
                    };
                };
            };
            /** @description cannot delete yourself, or a `reassignTo` that is the deleted user, inactive or not a user id */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the last password check is older than the window (`REAUTH_REQUIRED`) */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description user not found, or `reassignTo` names no user */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the last active admin cannot be deleted (`LAST_ADMIN`) */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the event could not be persisted */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    updateUser: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    roles?: string[];
                    username?: string;
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        _events: {
                            pipelines: {
                                attempts: number;
                                dead: boolean;
                                error: string | null;
                                event: string;
                                pipeline: string;
                                /** @enum {string} */
                                status: "done" | "error" | "pending" | "queued";
                            }[];
                            /** @enum {string} */
                            status: "done" | "error" | "pending" | "queued";
                        };
                        active: boolean;
                        createdAt: number;
                        id: string;
                        roles: string[];
                        username: string;
                    };
                };
            };
            /** @description neither username nor roles given, or an empty one */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the last password check is older than the window (`REAUTH_REQUIRED`) */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description user not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description another user holds the username, trimmed, in NFC and ignoring letter case (`CONFLICT`, `details.field` `username`), or the last active admin would lose the admin permission (`LAST_ADMIN`) */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the event could not be persisted */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    activateUser: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        _events: {
                            pipelines: {
                                attempts: number;
                                dead: boolean;
                                error: string | null;
                                event: string;
                                pipeline: string;
                                /** @enum {string} */
                                status: "done" | "error" | "pending" | "queued";
                            }[];
                            /** @enum {string} */
                            status: "done" | "error" | "pending" | "queued";
                        };
                        ok: boolean;
                    };
                };
            };
            /** @description invalid body */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the last password check is older than the window (`REAUTH_REQUIRED`) */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description user not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the event could not be persisted */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    deactivateUser: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        _events: {
                            pipelines: {
                                attempts: number;
                                dead: boolean;
                                error: string | null;
                                event: string;
                                pipeline: string;
                                /** @enum {string} */
                                status: "done" | "error" | "pending" | "queued";
                            }[];
                            /** @enum {string} */
                            status: "done" | "error" | "pending" | "queued";
                        };
                        ok: boolean;
                    };
                };
            };
            /** @description cannot deactivate yourself */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the last password check is older than the window (`REAUTH_REQUIRED`) */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description user not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the last active admin cannot be deactivated (`LAST_ADMIN`) */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the event could not be persisted */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    setPassword: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    password: string;
                };
            };
        };
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        _events: {
                            pipelines: {
                                attempts: number;
                                dead: boolean;
                                error: string | null;
                                event: string;
                                pipeline: string;
                                /** @enum {string} */
                                status: "done" | "error" | "pending" | "queued";
                            }[];
                            /** @enum {string} */
                            status: "done" | "error" | "pending" | "queued";
                        };
                        ok: boolean;
                    };
                };
            };
            /** @description password missing or too short, or the caller's own account */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the last password check is older than the window (`REAUTH_REQUIRED`) */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description user not found */
            404: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the event could not be persisted */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    resetSecondFactor: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        _events: {
                            pipelines: {
                                attempts: number;
                                dead: boolean;
                                error: string | null;
                                event: string;
                                pipeline: string;
                                /** @enum {string} */
                                status: "done" | "error" | "pending" | "queued";
                            }[];
                            /** @enum {string} */
                            status: "done" | "error" | "pending" | "queued";
                        };
                        enrollmentCode: string;
                        ok: boolean;
                    };
                };
            };
            /** @description the caller's own account */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the last password check is older than the window (`REAUTH_REQUIRED`) */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description the event could not be persisted */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    listAssignableRoles: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        roles: string[];
                    };
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission users.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    secondFactorUsers: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": string[];
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission users.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
    secondFactorStates: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description ok */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        [key: string]: "none" | "pending" | "confirmed";
                    };
                };
            };
            /** @description not authenticated */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description missing permission users.manage */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description internal error */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
            /** @description temporarily unavailable; retry after the Retry-After header */
            503: {
                headers: {
                    /** @description seconds until the client may retry */
                    "Retry-After"?: number;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Error"];
                };
            };
        };
    };
}
