import { schemaWalk, type SchemaWalk } from "@michaelthielemann/kestrel-contracts/helpers/schema-walk";
import type { SerializedBlock } from "../app/types/kestrel";
import { blockSchema } from "../block-schema";
import type { FieldTypes } from "../field-types";
import { matchesPattern } from "../schema-pattern";

/** What the server says about each part of a stored body with these blocks and declared field types. */
export const blockWalk = (blocks: readonly SerializedBlock[], fieldTypes?: FieldTypes): SchemaWalk => schemaWalk(blockSchema(blocks, fieldTypes), matchesPattern);
