# META-PROPS

このワークスペースで STATE.jsonl に書く prop（スレッドの紐付け）の決まり。AI はスレッドを立ち上げるとき・prop を足すときにこれを読む。書式（キー・kind の種類）は kickoff スキルの「4」と `_ops/schema/state.schema.json` にある。ここには**このワークスペースでの使い方**だけを書く。

## group の語彙

- （まだ決まりなし）

<!-- 例:
- `docs`: 設計書のリポジトリ（repos/design）
- `impl`: 実装のリポジトリ（repos/app）
- `mock`: モックのリポジトリ（repos/mock）
-->

## 書く prop

- （まだ決まりなし。kickoff の「4」の表に従う）

<!-- 例:
- 各 group に、分かっていれば branch・worktree・pr を書く。
- チケットは group なしの ticket で書く。
-->

## パスの書き方

- （まだ決まりなし）

<!-- 例:
- リポジトリは repos/<名前>、ワークツリーは repos/<名前>.worktrees/<ブランチ名>。
-->

## 例

<!--
{"type":"prop","group":"docs","kind":"branch","value":"feat-login"}
{"type":"prop","group":"docs","kind":"worktree","value":"repos/design.worktrees/feat-login"}
{"type":"prop","group":"docs","kind":"pr","value":"https://github.com/example/design/pull/12"}
{"type":"prop","kind":"ticket","value":"https://redmine.example.com/issues/123"}
{"type":"prop","kind":"path","name":"画面仕様の打合せメモ","value":"_ops/shared/meeting-0401.md"}
-->
