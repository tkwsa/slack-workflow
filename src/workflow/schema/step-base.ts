import { conditionSchema } from "./condition.ts";
import { idSchema } from "./fields.ts";

/** どのステップにも書ける項目。`if` が偽ならそのステップだけ飛ばす */
export const stepBase = { id: idSchema, if: conditionSchema.optional() };
