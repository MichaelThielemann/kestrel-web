import { isRecord, type Api } from "./api.ts";

/** Takes every job of the account off the server, so that the next flow finds an empty job line. */
export async function dropJobs(api: Api): Promise<void> {
  const { items } = await api.call("GET", "/admin/bulk-jobs?limit=100");
  if (!Array.isArray(items)) return;
  for (const job of items) if (isRecord(job) && typeof job.id === "string") await api.call("POST", `/admin/bulk-jobs/${job.id}/remove`);
}
