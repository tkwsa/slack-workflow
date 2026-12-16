import { html } from "hono/html";
import type { Messages } from "./messages.ts";

/** 新規作成画面に最初から入れておく定義 */
const NEW_WORKFLOW_SOURCE = `id: my-workflow
name: New workflow
description: Reply to hello
trigger:
  type: message
  pattern: hello
steps:
  - id: reply
    type: slack.post
    text: "Hi <@{{ trigger.user }}>"
    thread: true
`;

export const en: Messages = {
  lang: "en",
  dateLocale: "en-US",
  slackStatus(connected) {
    return `Slack: ${connected ? "connected" : "not connected (UI and test runs only)"}`;
  },
  command(command) {
    return `Command ${command}`;
  },
  message(pattern) {
    return `Message /${pattern}/`;
  },
  mention(pattern) {
    return pattern === undefined ? "Mention" : `Mention /${pattern}/`;
  },
  schedule(cron, timezone) {
    return `Schedule ${cron}${timezone === undefined ? "" : ` (${timezone})`}`;
  },
  and: " and ",
  or: " or ",
  triggerChannel: "(the trigger's channel)",
  replyInThread: "Reply in the trigger's thread",
  filterCondition: "pass when",
  iterations(count) {
    return `Results per item (${count})`;
  },
  iterationIndex(index) {
    return `Item ${index}`;
  },
  calls(count) {
    return `Results of the called workflow (${count} steps)`;
  },
  now: "(now)",
  listItem: "(the item itself)",
  runMode(mode) {
    return mode === "test" ? "Test (no Slack posts, only GET http requests)" : "Live";
  },
  stoppedBy(stepId) {
    return `Stopped at ${stepId}`;
  },
  onError: "When a step fails (onError)",
  skipCause(cause) {
    switch (cause.kind) {
      case "previous-failed":
        return "An earlier step failed";
      case "stopped":
        return `Stopped at ${cause.by}`;
      case "condition-false":
        return "The if condition is false";
    }
  },
  triggerInput: "Trigger input",
  stepHeaders: ["Step", "Status", "Time", "Input / output"],
  noRuns: "No runs yet",
  runHeaders: ["Time", "Workflow", "Kind", "Status"],
  nextRun(time) {
    return `next ${time}`;
  },
  workflows: "Workflows",
  newWorkflow: "New workflow",
  readOnlyNote:
    "This UI is read-only. Change definitions in the repository (by pull request). Test runs can change only the trigger input.",
  readOnly: "Definitions can't be created or saved in the read-only UI",
  testRunNoteReadOnly:
    "Test runs use the saved definition. slack.post shows the message instead of posting it, and wait doesn't wait. http sends only GET requests unless a step sets sendInTest: true; steps that read an unsent request get an empty result, so they may behave differently than in a live run. llm makes real requests.",
  workflowHeaders: ["id", "Name", "Trigger", "Steps"],
  definitionError(errors) {
    return `Invalid definition: ${errors.join(" / ")}`;
  },
  recentRuns: "Recent runs",
  definition: "Definition (YAML)",
  testInput: "Trigger input for test runs (JSON)",
  testRunNote:
    "Test runs use the unsaved definition. slack.post shows the message instead of posting it, and wait doesn't wait. http sends only GET requests unless a step sets sendInTest: true; steps that read an unsent request get an empty result, so they may behave differently than in a live run. llm makes real requests.",
  create: "Create",
  save: "Save",
  testRun: "Test run",
  testResult: "Test result",
  runTitle(workflowName) {
    return `Run of ${workflowName}`;
  },
  runHeading(workflowLink) {
    return html`Run of ${workflowLink}`;
  },
  notFound: "Not found",
  notFoundBody(backLink) {
    return html`Not found. ${backLink("Back to the list")}`;
  },
  saved: "Saved",
  payloadNotObject: "The trigger input must be a JSON object",
  newWorkflowSource: NEW_WORKFLOW_SOURCE,
};
