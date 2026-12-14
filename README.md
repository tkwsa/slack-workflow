# tasuki

駅伝の襷のように、ステップが前の結果を次へ渡していく Slack のワークフロー。

Slack App（[Bolt for JavaScript](https://docs.slack.dev/tools/bolt-js/)）で動くワークフローを YAML で定義し、ブラウザで閲覧・編集・テスト実行できるようにした手元用の試作。

- ワークフローは `workflows/*.yaml` に 1 ファイル 1 本で置く。画面で保存すると、このファイルが書き換わる
- Slack とは Socket Mode でつなぐので、公開 URL は要らない
- Slack のトークンが無くても、画面とテスト実行は動く

## 動かし方

Node.js 24 以上と pnpm が要る。

```sh
pnpm install
cp .env.example .env   # Slack につなぐときだけトークンを書く
pnpm dev               # http://127.0.0.1:3000
```

### Slack につなぐ

1. [Slack API](https://api.slack.com/apps) で「Create New App」→「From an app manifest」を選び、`slack-app-manifest.yaml` を貼り付ける
2. 「Basic Information」→「App-Level Tokens」で `connections:write` のトークン（`xapp-`）を作り、`SLACK_APP_TOKEN` に書く
3. ワークスペースにインストールし、「OAuth & Permissions」の Bot User OAuth Token（`xoxb-`）を `SLACK_BOT_TOKEN` に書く
4. 使うチャンネルに App を招待する

スラッシュコマンドは Slack 側にも登録が要る。ワークフローでコマンドを増やしたら、マニフェストにも足して App を更新する。

## ワークフローの書き方

```yaml
id: github-status # ファイル名（github-status.yaml）と同じにする
name: GitHub の稼働状況
description: 任意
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

### トリガー

| type       | 項目                                  | 起動するとき                                             | テンプレートで使える値                                            |
| ---------- | ------------------------------------- | -------------------------------------------------------- | ----------------------------------------------------------------- |
| `command`  | `command`                             | スラッシュコマンド                                       | `trigger.user` `trigger.channel` `trigger.command` `trigger.text` |
| `message`  | `pattern`（正規表現）                 | 本文が pattern に当たるメッセージ                        | `trigger.user` `trigger.channel` `trigger.text` `trigger.ts`      |
| `mention`  | `pattern`（省略可）                   | App へのメンション（本文は先頭のメンションを外したもの） | 同上                                                              |
| `schedule` | `cron` `channel` `timezone`（省略可） | cron の時刻                                              | `trigger.channel` `trigger.firedAt`                               |

### ステップ

ステップは上から順に動く。途中で失敗したら、残りは実行しない。

| type         | 項目                                                                                       | 出力                                                                  |
| ------------ | ------------------------------------------------------------------------------------------ | --------------------------------------------------------------------- |
| `template`   | `text`                                                                                     | `{ text }`                                                            |
| `http`       | `url` `method`（既定 GET） `headers` `body`                                                | `{ status, ok, body }`。JSON なら body はオブジェクト。4xx/5xx は失敗 |
| `slack.post` | `text` `channel`（既定はトリガーのチャンネル） `thread`（true でトリガーのスレッドに返信） | `{ channel, ts }`                                                     |

文字列の中の `{{ path }}` は、`trigger.*` `steps.<ステップ id>.*` `env.*` の値で置き換わる。

- Slack の入力を URL や JSON に埋め込むときは、フィルタでエスケープする。`{{ trigger.text | url }}` は URL 用、`{{ trigger.text | json }}` は JSON の値（引用符付き）になる。そのまま埋め込むと、入力でクエリや JSON を書き換えられる
- API トークンなどは YAML に書かず、`WF_` で始まる環境変数に置いて `{{ env.WF_API_TOKEN }}` で引く。`WF_` 以外（Slack のトークンなど）は引けない。4 文字以上の値は、実行結果の画面とログで `***` になる
- 編集・削除やスレッドからのチャンネル同時投稿など、subtype 付きのメッセージでは起動しない

## 画面

- 一覧: ワークフロー、定期実行の次回時刻、直近の実行
- 詳細: トリガーからステップまでの流れ、YAML の編集と保存
- テスト実行: 保存前の定義と、任意のトリガー入力（JSON）で動かす。`slack.post` は投稿せずに投稿内容だけを表示する。`http` は実際にリクエストする
- 実行結果: ステップごとの状態・時間・入出力

実行履歴はメモリに直近 50 件だけ持つので、再起動すると消える。

YAML をエディタで直接書き換えても、Slack からの起動と画面にはすぐ反映される。定期実行の登録だけは画面から保存したときに更新されるので、直接書き換えたら再起動する。

画面には認証が無い。既定では `127.0.0.1` でだけ待ち受ける。他の端末から開けるようにはしないこと。

## 開発

```sh
pnpm check       # Biome（format と lint）
pnpm typecheck
pnpm test
```
