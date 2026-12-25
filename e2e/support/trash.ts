import { isRecord, type Api } from "./api.ts";

const PAGE = 100;

/** Deletes the just trashed pages `documents` for good: the trash takes the ids of its entries, not those of the documents. */
export async function purgeTrashed(api: Api, documents: readonly string[]): Promise<void> {
  const wanted = new Set(documents);
  const ids: string[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const { items } = await api.call("GET", `/admin/pages/trash?limit=${PAGE}&offset=${offset}`);
    if (!Array.isArray(items)) throw new Error("the trash of the pages answered without items");
    for (const entry of items) if (isRecord(entry) && typeof entry.id === "string" && typeof entry.documentId === "string" && wanted.has(entry.documentId)) ids.push(entry.id);
    if (items.length < PAGE) break;
  }
  for (let from = 0; from < ids.length; from += PAGE) await api.call("POST", "/admin/pages/trash/purge", { ids: ids.slice(from, from + PAGE) });
}
