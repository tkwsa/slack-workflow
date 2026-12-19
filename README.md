# tasuki

[![CI](https://github.com/tkwsa/tasuki/actions/workflows/ci.yml/badge.svg)](https://github.com/tkwsa/tasuki/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Demo](https://img.shields.io/badge/demo-tasuki.tkwsa.dev-orange)](https://tasuki.tkwsa.dev/demo/)

English | [日本語](README.ja.md)

Slack workflows whose steps hand their results to the next, like the _tasuki_ sash that runners pass along in an ekiden relay.

A local prototype that runs workflows defined in YAML on a Slack app ([Bolt for JavaScript](https://docs.slack.dev/tools/bolt-js/)), with a browser UI to view, edit and test-run them.

- Each workflow is one file in `workflows/*.yaml`. Saving in the UI rewrites that file
- By default tasuki connects to Slack over Socket Mode, so no public URL is needed (it can also receive requests over the HTTP Events API)
- The UI and test runs work without Slack tokens

## Getting started

Requires Node.js 24 or later and pnpm.

```sh
pnpm install
cp .env.example .env   # add tokens only when connecting to Slack
pnpm dev               # http://127.0.0.1:3000
```

### Connecting to Slack

1. On [Slack API](https://api.slack.com/apps), choose "Create New App" → "From an app manifest" and paste `slack-app-manifest.yaml`
2. Under "Basic Information" → "App-Level Tokens", create a token (`xapp-`) with `connections:write` and set it as `SLACK_APP_TOKEN`
3. Install the app to your workspace and set the Bot User OAuth Token (`xoxb-`) from "OAuth & Permissions" as `SLACK_BOT_TOKEN`
4. Invite the app to the channels you use

Slash commands must also be registered on the Slack side. When a workflow adds a command, add it to the manifest too and update the app.

When Slack resends an event because the response was late (reason `http_timeout`), tasuki drops it so the workflow doesn't run twice. Resends after a connection error or similar, where the first delivery never arrived, still run. This is the same for Socket Mode and HTTP.

### Receiving over HTTP (Events API)

Socket Mode keeps a connection open to Slack, so the process has to keep running. In environments that start only when a request arrives (such as Cloud Run with a minimum of 0 instances), receive over HTTP instead.

1. Set `SLACK_MODE=http` and `SLACK_SIGNING_SECRET` (the Signing Secret under "Basic Information") in `.env`. `SLACK_APP_TOKEN` isn't needed
2. Requests from Slack are received at `/slack/events` on `SLACK_PORT` (default 3001) and `SLACK_HOST` (default 0.0.0.0). Point your public URL there
3. In the manifest, set `settings.socket_mode_enabled` to `false`, set `settings.event_subscriptions.request_url` and each slash command's `url` to `https://<public URL>/slack/events`, and update the app

- Bolt verifies request signatures. Commands and events are acknowledged before the workflow runs, so they stay within Slack's 3-second limit while an instance is running. Starting from 0 instances can take more than 3 seconds, and Slack then shows a timeout for slash commands (the workflow still runs afterwards)
- Keep `SLACK_PORT` different from the UI's `PORT` (tasuki refuses to start if they are the same). Over HTTP, tasuki also refuses to start if it can't open the listener. On platforms that set `PORT` for you, such as Cloud Run, set the container port to `SLACK_PORT` and give the UI's `PORT` a different value
- Workflows keep running after the response. On platforms that throttle CPU once a response is sent, allocate CPU outside request handling too (on Cloud Run, "CPU always allocated"). Otherwise long workflows stop partway
- On a stop signal (SIGTERM), tasuki waits up to 8 seconds for running workflows before exiting. Longer ones are cut off
- The UI (`PORT` / `HOST`) stays on its own port and has no authentication, so don't expose it
- Scheduled runs (the `schedule` trigger) use a clock inside the process, so they don't run while there are 0 instances. If you use them, set the minimum instances to 1 or run in Socket Mode

### Landing page and demo

`site/` holds the landing page (in English) and `src/demo/` holds a demo that runs entirely in the browser. The demo embeds `src/demo/workflows/*.yaml` (English samples) and runs the real UI and engine in the browser with the UI in English (engine error messages stay in Japanese). Slack posts, HTTP and LLM calls return simulated replies and never leave the browser. Edits are kept only in memory and are lost on reload.

```sh
pnpm build:site   # write to site-dist/
pnpm dev:site     # build and serve at http://127.0.0.1:8000 (the demo is at /demo/)
```

To host it on Cloudflare Pages, set the build command to `pnpm build:site` and the output directory to `site-dist`. Pages inside the demo are addressed with the URL hash, as in `/demo/#/workflows/hello`, so no rewrite rules are needed on the host.

## Writing workflows

```yaml
id: github-status # must match the file name (github-status.yaml)
name: GitHub status
description: optional
trigger:
  type: command
  command: /gh-status
steps:
  - id: fetch
    type: http
    url: https://www.githubstatus.com/api/v2/status.json
  - id: compose
    type: template
    text: "GitHub: {{ steps.fetch.body.status.description }}"
  - id: post
    type: slack.post
    text: "{{ steps.compose.text }}"
```

### Triggers

| type       | Fields                                                | Runs when                                                       | Values available in templates                                                                  |
| ---------- | ----------------------------------------------------- | --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `command`  | `command`                                             | A slash command is used                                         | `trigger.user` `trigger.channel` `trigger.command` `trigger.text`                              |
| `message`  | `pattern` (regular expression) `bots` (default false) | A message's text matches the pattern                            | `trigger.user` `trigger.channel` `trigger.text` `trigger.ts` (`trigger.bot` for posts by bots) |
| `mention`  | `pattern` (optional) `bots` (default false)           | The app is mentioned (the text has the leading mention removed) | Same as above                                                                                  |
| `schedule` | `cron` `channel` `timezone` (optional)                | At the cron time                                                | `trigger.channel` `trigger.firedAt`                                                            |

### Steps

Steps run from top to bottom. If one fails, the rest don't run.

| type         | In n8n terms                                 | Fields                                                                                                                                         | Output                                                                                           |
| ------------ | -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `template`   |                                              | `text`                                                                                                                                         | `{ text }`                                                                                       |
| `http`       | HTTP Request                                 | `url` `method` (default GET) `headers` `body` `sendInTest` (default false)                                                                     | `{ status, ok, body }`. A JSON body becomes an object. 4xx/5xx fail the step                     |
| `slack.post` | Slack                                        | `text` `channel` (default: the trigger's channel) `thread` (true replies in the trigger's thread)                                              | `{ channel, ts }`                                                                                |
| `set`        | Edit Fields (Set)                            | `values` (strings inside are rendered as templates)                                                                                            | The rendered `values`                                                                            |
| `filter`     | Filter                                       | `condition`                                                                                                                                    | `{ passed }`. If false, the remaining steps are skipped and the run ends (not a failure)         |
| `loop`       | Loop Over Items                              | `items` (a template that yields an array) `steps` (steps to run for each item)                                                                 | An array of `{ <inner step id>: output }`, one per item                                          |
| `wait`       | Wait                                         | `seconds` (up to 3600)                                                                                                                         | `{ waitedSeconds }`                                                                              |
| `llm`        | AI (Anthropic)                               | `prompt` `system` `model` (default claude-opus-5-5) `maxTokens` (default 4096) `effort` `timeoutSeconds` (default 60) `maxRetries` (default 1) | `{ text, model, stopReason, usage }`                                                             |
| `fail`       | Stop and Error                               | `message`                                                                                                                                      | None. Fails the run with the rendered `message` and skips the rest                               |
| `list`       | Sort / Limit / Remove Duplicates / Split Out | `items` (a template that yields an array) `unique` `sort` `limit` `pluck` (at least one)                                                       | The transformed array                                                                            |
| `workflow`   | Execute Workflow                             | `workflow` (the id of the workflow to call) `input` (the value that becomes the called workflow's `trigger`)                                   | The called workflow's `{ <step id>: output }`. Fails if the called workflow fails                |
| `datetime`   | Date & Time                                  | `value` (ISO 8601 or UNIX seconds; now if omitted) `add` (`days` `hours` `minutes` `seconds`) `timezone` (default UTC)                         | `{ iso, unix, timezone, date, time, datetime, year, month, day, hour, minute, second, weekday }` |

Under `onError` you can list steps that run only when one of the `steps` fails (like n8n's Error Workflow). Besides the outputs of `steps`, they can read `{{ error.stepId }}` (the step that failed) and `{{ error.message }}` (the reason).

```yaml
onError:
  - id: report-failure
    type: slack.post
    channel: C0123ALERT
    text: "{{ error.stepId }} failed: {{ error.message }}"
```

- If `onError` fails, the run's result is still the original failure (the results of `onError` appear in a separate table on the run page)
- Step ids must not overlap between `steps` and `onError`
- The `onError` of a workflow called by a `workflow` step doesn't run. A failure in the called workflow becomes a failure of the caller, so handle it in the caller's `onError`
- So that `onError` can still report a run stopped by the step limit (1000 steps), its steps are counted afresh. `llm` calls are not counted afresh; they are counted together with `steps` (in a run that failed on the `llm` limit, `llm` steps in `onError` also fail)
- When a run started from a slash command fails and every `onError` step succeeds, tasuki doesn't send the user the failure reply that only they can see (it does if `onError` fails)

Any step can have an `if` condition. If it is false, only that step is skipped and the following steps continue (like n8n's IF).

```yaml
- id: notify
  type: slack.post
  text: There are {{ steps.fetch.body.failed }} failures
  if:
    value: "{{ steps.fetch.body.failed }}"
    gt: 0
```

A condition (`if`, or `condition` in `filter`) renders `value` as a template and compares the resulting string with one comparison.

| Comparison            | True when                                                                            |
| --------------------- | ------------------------------------------------------------------------------------ |
| `equals` `notEquals`  | The strings are equal / different (the other side can use templates too)             |
| `contains`            | The string contains the text                                                         |
| `matches`             | The string matches the regular expression                                            |
| `gt` `gte` `lt` `lte` | Greater / greater or equal / less / less or equal as numbers (fails if not a number) |
| `exists`              | `true`: not empty; `false`: empty (a missing value or null is also empty)            |

To combine conditions, list them under `all:` (every one) or `any:` (at least one).

- In `set` and in `loop`'s `items`, a string that is a single `{{ }}`, such as `"{{ steps.fetch.body.items }}"`, keeps the array, object or number as it is instead of becoming a string
- Steps inside a `loop` can use `item` (the current item) and `index` (from 0), and can read the outputs of outer steps. When a `filter` inside is false, only that item stops and is left out of the output. `loop` can't be nested. One loop handles up to 100 items
- Step ids must be unique across the whole workflow, including steps inside `loop`
- `list` applies, in this order: remove duplicates (`unique`) → sort (`sort`) → limit the count (`limit`) → pick values (`pluck`). `unique: true` compares the items themselves; a path (such as `user.id`) compares that value, and the first occurrence is kept. Items without a value at the `unique` path all count as the same "no value", so only one of them is kept. `sort` takes `by` (the item itself if omitted) and `order` (`asc` / `desc`, default `asc`); numbers are compared by size and everything else as strings, with numbers before strings. Items without a value go last in either order. One step handles up to 10000 items
- `workflow` can call only saved workflows with valid definitions. The called workflow's trigger isn't used; it runs from the top with `input` as its `trigger` (to omit the `slack.post` channel there, pass `channel` in `input`). In a test run, the called workflow is a dry run too. Calls that loop back, including to the workflow itself, fail, and calls can be nested up to 5 levels. The `llm` call limit counts the called workflows too
- One run can execute up to 1000 steps, including steps inside `loop` and in workflows called by `workflow` (steps skipped by `if` don't count). Calling `workflow` inside `loop` multiplies the count, so the step that goes over the limit fails. `onError` is counted separately from `steps`
- `datetime`'s `add` adds elapsed time, so across a daylight saving change the calendar time is off by an hour. `value` is ISO 8601 with an offset (`2026-12-16T09:00:00+09:00`; `Z` works too) or UNIX seconds (digits only; Slack's `ts` format also works). A date and time without an offset would be read in the server's time zone and shift, so it fails. To pass the result of an earlier `datetime`, use its `iso`
- If a workflow that runs long because of `wait` or `llm` is started from a slash command, the failure notice may not arrive (the URL used to reply to the command expires after 30 minutes). Use long waits with scheduled or message triggers
- Don't put `{{ env.* }}` in an `llm` prompt. If the reply changes its form, it won't be masked and will remain in Slack and in the run results
- `llm` calls the Claude API. Authenticate with `ant auth login` (sign in in the browser) or the `ANTHROPIC_API_KEY` environment variable. When a request is declined for safety reasons, tasuki continues with the API's default fallback model. If that is declined too, the step fails
- If an `llm` reply is cut off by `maxTokens`, the step fails (cut-off text is not posted). `timeoutSeconds` is the limit for each attempt; with retries, a call can take about (`maxRetries` + 1) times as long, plus the wait before each retry (for rate limits, the number of seconds the API specifies). During that time it keeps one of the concurrency slots described below. A reply cut off by the context window limit also fails
- `llm` calls have limits. At most `LLM_MAX_CONCURRENCY` calls (default 4) run at once across the process; the rest wait their turn (the wait has no limit and isn't included in `timeoutSeconds`). One run can make at most `LLM_MAX_CALLS_PER_RUN` calls (default 20), including inside `loop`; the step that goes over fails. Calls are counted per step and SDK retries aren't counted, so billed requests can be up to (`maxRetries` + 1) times this. Both can be changed with environment variables

`{{ path }}` in a string is replaced with the value from `trigger.*`, `steps.<step id>.*` or `env.*`.

- When embedding Slack input in a URL or JSON, escape it with a filter. `{{ trigger.text | url }}` is for URLs and `{{ trigger.text | json }}` gives a JSON value (with quotes). Embedded as is, the input could rewrite the query or the JSON
- Don't write API tokens and the like in YAML. Put them in environment variables starting with `WF_` and read them with `{{ env.WF_API_TOKEN }}`. Variables without the `WF_` prefix (such as the Slack tokens) can't be read. Values of 4 or more characters are shown as `***` in the run results and logs
- Messages with a subtype, such as edits, deletions and thread replies also sent to the channel, don't trigger workflows (except `bot_message`, posts by bots such as webhooks)
- Posts by bots (such as alerts from monitoring tools) don't trigger workflows by default. Add `bots: true` to a `message` / `mention` trigger to allow them; `trigger.bot` then holds the posting bot's id. tasuki's own posts never trigger workflows, regardless of `bots`, to prevent infinite loops. However, a `bots: true` workflow that posts to the same channel through a webhook or another bot isn't recognized as its own post and could loop. So runs started by bot posts are limited to 5 per minute for each pair of workflow and channel (the rest don't start and are logged)
- For posts by bots, the `message` pattern is matched against the text joined with the pretext / title / text of its attachments (or the fallback if those are missing), because alerts often have empty text with everything in attachments. `trigger.text` is this joined text too. Posts by people and `mention` still use only the text

## UI

The UI (Studio) is split into panes that can be resized and collapsed.

- Left: workflows and the next time of scheduled runs. With nothing open, the main area shows recent runs
- Center: the YAML editor. Definition errors are marked on their lines and listed below the editor (view only when `UI_READ_ONLY=true`)
- Right: the graph of the definition, from the trigger down through the steps. `loop` is drawn as a box holding its steps, and `onError` as a separate column. It follows the YAML as you type; while the YAML has errors it keeps the last valid graph. Click a node to jump to its line in the YAML. After a test run, each node shows its status
- Editing from the graph: use + on a line to add a step there, or the box at the end of a column to add one at its end (including inside `loop` and `onError`). Drag a step to reorder it within its column. Click a step to get a form for its type, fields and `if` on the far right, with buttons to move, duplicate and delete it. Fields that take templates can insert `{{ }}` for a value the step can read (the trigger input, outputs of earlier steps, `item` in a `loop`, and so on). Every action only rewrites the YAML, keeping comments and formatting elsewhere, and the editor's undo (and ↶ ↷ in the bar) reverts it. While the YAML can't be read, the graph can't be edited
- Views: switch between Graph (graph and form), Split (everything) and YAML (editor only) in the bar
- Bottom: the trigger input for test runs, the test result, and recent runs of the workflow
- Test run: runs the unsaved definition (the saved one when `UI_READ_ONLY=true`) with any trigger input (JSON). `slack.post` shows the message instead of posting it. `wait` doesn't wait. `http` actually sends only GET requests; POST and the like aren't sent and return `{ status: null, ok: true, body: null, dryRun: true }` (so that writes and notifications aren't triggered by trying things out. To send a step even in test runs, set `sendInTest: true`. Because an unsent request has an empty output, later steps that read it in `if` / `filter` / `loop` or in other URLs may behave differently than in a live run. Some APIs write or notify even on GET, so don't try such URLs in test runs). `llm` makes real requests (and is billed)
- Run results: each step's status, time, input and output. For `loop`, the results for each item are shown too

Run history keeps only the last 50 runs in memory, so it is lost on restart.

Edits made to the YAML directly in an editor take effect immediately for Slack and the UI. Only the scheduled run registrations are updated when saving from the UI, so restart after editing files directly.

The UI has no authentication. By default it listens only on `127.0.0.1`. Don't make it reachable from other machines.

To manage definitions in a repository and change them only through pull requests, make the UI read-only with `UI_READ_ONLY=true`.

- Create and save actions are hidden, and create and save requests to the API are refused with 403. The editor is read-only
- Test runs are still available, but they use the saved definition, not the submitted one (so the UI can't be used to run arbitrary definitions). Only the trigger input can be changed
- Even read-only, there is no authentication, and it isn't meant to be exposed. Test runs actually execute the saved definition's `http` steps (GET and `sendInTest: true`) and `llm` steps, with the trigger input expanded into them. Even when read-only, don't make it reachable from other machines
- Since nothing is saved from the UI, scheduled run registrations don't change until you restart after pulling the repository changes

## Development

```sh
pnpm check       # Biome (format and lint)
pnpm typecheck
pnpm test
pnpm dev:studio  # rebuild the UI into studio-dist/ whenever its files change
```

The server is Hono (a JSON API under `/api`), and the UI is a React app in `src/studio/` (CodeMirror for the editor, React Flow for the graph), bundled into `studio-dist/` by `pnpm build:studio`. `pnpm dev` builds it first; `pnpm start` only serves what is already in `studio-dist/` (so production images don't need esbuild), so run `pnpm build:studio` before deploying. The browser demo runs the same UI against the API running inside the page.
