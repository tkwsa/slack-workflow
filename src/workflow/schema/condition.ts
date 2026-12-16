import * as z from "zod";
import { idSchema, regExpPattern } from "./fields.ts";

const TEXT_OPERATORS = ["equals", "notEquals", "contains", "matches"] as const;
const NUMBER_OPERATORS = ["gt", "gte", "lt", "lte"] as const;
const COMPARISON_OPERATORS = [...TEXT_OPERATORS, ...NUMBER_OPERATORS, "exists"] as const;

/** 読み込んだ後の比べ方。YAML の `equals: x` は `{ operator: "equals", operand: "x" }` になる */
export type Comparison = { value: string } & (
  | { operator: (typeof TEXT_OPERATORS)[number]; operand: string }
  | { operator: (typeof NUMBER_OPERATORS)[number]; operand: number }
  | { operator: "exists"; operand: boolean }
);

/** `value`（テンプレート）を 1 つの演算子で比べる。n8n の IF の 1 行に当たる */
const comparisonSchema = z
  .object({
    value: z.string(),
    equals: z.string().optional(),
    notEquals: z.string().optional(),
    contains: z.string().optional(),
    matches: regExpPattern.optional(),
    gt: z.number().optional(),
    gte: z.number().optional(),
    lt: z.number().optional(),
    lte: z.number().optional(),
    exists: z.boolean().optional(),
  })
  .strict()
  .refine(
    function (comparison) {
      return (
        COMPARISON_OPERATORS.filter(function (op) {
          return comparison[op] !== undefined;
        }).length === 1
      );
    },
    { message: `比べ方を 1 つだけ書く（${COMPARISON_OPERATORS.join(" / ")}）` },
  )
  .transform(function ({ value, ...operators }): Comparison {
    for (const operator of TEXT_OPERATORS) {
      const operand = operators[operator];
      if (operand !== undefined) {
        return { value, operator, operand };
      }
    }
    for (const operator of NUMBER_OPERATORS) {
      const operand = operators[operator];
      if (operand !== undefined) {
        return { value, operator, operand };
      }
    }
    // refine で 1 つだけあると確かめたので、残りは exists
    return { value, operator: "exists", operand: operators.exists === true };
  });

export const conditionSchema = z.union([
  comparisonSchema,
  z.object({ all: z.array(comparisonSchema).min(1) }).strict(),
  z.object({ any: z.array(comparisonSchema).min(1) }).strict(),
]);

/** どのステップにも書ける項目。`if` が偽ならそのステップだけ飛ばす */
export const stepBase = { id: idSchema, if: conditionSchema.optional() };
