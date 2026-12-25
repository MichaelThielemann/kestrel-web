import bulk from "@michaelthielemann/kestrel-bulk-default";
import { z } from "zod";
import { boundaryCast } from "@michaelthielemann/kestrel/cast";

const schema = bulk.describe?.({}).start?.("publish").input;

/** The body `bulk.start` takes, as the installed module describes it. */
export const bulkStartRequest = z.fromJSONSchema(boundaryCast<Parameters<typeof z.fromJSONSchema>[0]>(schema, "host"));
