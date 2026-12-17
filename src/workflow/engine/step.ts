import { evaluate } from "../condition.ts";
import { type JsonObject, type LeafStep, MAX_LIST_ITEMS } from "../schema.ts";
import { render, resolve } from "../template.ts";
import { runDatetime } from "./datetime.ts";
import { realSleep } from "./deps.ts";
import { runHttp } from "./http.ts";
import { transformList } from "./list.ts";
import { runLlm } from "./llm.ts";
import { type Runtime, resolveItems, StepError, type StepOutcome } from "./runtime.ts";
import { runSlackPost } from "./slack.ts";

/** ほかのステップを中に持たないステップを動かす */
export async function runStep(
  step: LeafStep,
  context: JsonObject,
  runtime: Runtime,
): Promise<StepOutcome> {
  const { deps } = runtime;
  switch (step.type) {
    case "template": {
      const text = render(step.text, context);
      return { input: { text }, output: { text } };
    }
    case "http":
      return runHttp(step, context, deps);
    case "slack.post":
      return runSlackPost(step, context, deps);
    case "set": {
      const output = resolve(step.values, context);
      return { input: {}, output };
    }
    case "filter": {
      const passed = evaluate(step.condition, context);
      return passed
        ? { input: {}, output: { passed } }
        : { input: {}, output: { passed }, stop: true };
    }
    case "fail": {
      const message = render(step.message, context);
      throw new StepError(message, { message });
    }
    case "list": {
      const items = resolveItems(step.items, context, MAX_LIST_ITEMS);
      return { input: { items }, output: transformList(step, items) };
    }
    case "datetime":
      return runDatetime(step, context, deps);
    case "wait": {
      const input: JsonObject = { seconds: step.seconds };
      const { dryRun } = await (deps.sleep ?? realSleep)(step.seconds * 1000);
      return {
        input,
        output: dryRun ? { waitedSeconds: 0, dryRun } : { waitedSeconds: step.seconds },
      };
    }
    case "llm":
      return runLlm(step, context, runtime);
  }
}
