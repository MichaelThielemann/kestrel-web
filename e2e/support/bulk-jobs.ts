import { isRecord, type Api } from "./api.ts";

/** Takes every job of the account off the server, so that the next flow finds an empty job line. */
export async function dropJobs(api: Api): Promise<void> {
  const { items } = await api.call("GET", "/admin/bulk-jobs?limit=100");
  if (!Array.isArray(items)) return;
  for (const job of items) if (isRecord(job) && typeof job.id === "string") await api.call("POST", `/admin/bulk-jobs/${job.id}/remove`);
}

/** Deletes the just trashed pages `documents` for good: the trash takes the ids of its entries, not those of the documents. */
export async function purgeTrashed(api: Api, documents: readonly string[]): Promise<void> {
  const { items } = await api.call("GET", "/admin/pages/trash?limit=100");
  if (!Array.isArray(items)) return;
  const ids = items.flatMap((entry: unknown) => (isRecord(entry) && typeof entry.id === "string" && typeof entry.documentId === "string" && documents.includes(entry.documentId) ? [entry.id] : []));
  if (ids.length > 0) await api.call("POST", "/admin/pages/trash/purge", { ids });
}
