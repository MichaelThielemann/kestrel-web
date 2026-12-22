import { createHash } from "node:crypto";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { DATA_DIR } from "./env.ts";

let connection: DatabaseSync | undefined;

function changeSessionRow(token: string, sql: string, ...params: number[]): void {
  connection ??= new DatabaseSync(join(DATA_DIR, "kestrel.db"));
  const id = createHash("sha256").update(token).digest("base64url");
  const changed = connection.prepare(sql).run(...params, id).changes;
  if (changed !== 1) throw new Error(`expected one session row for the token, found ${String(changed)}`);
}

/** Moves the last password check of the session behind `token` back by `seconds`, as if it had been made that long ago. */
export function ageSessionAuth(token: string, seconds: number): void {
  changeSessionRow(token, 'UPDATE "authn_sessions" SET "authTime" = "authTime" - ? WHERE "id" = ?', seconds * 1000);
}

/** Ends the session behind `token` on the server, as its expiry would: the next request with it answers 401. */
export function endSession(token: string): void {
  changeSessionRow(token, 'DELETE FROM "authn_sessions" WHERE "id" = ?');
}
