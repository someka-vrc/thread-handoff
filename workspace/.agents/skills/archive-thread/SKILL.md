---
name: archive-thread
description: スレッドのアーカイブ。スレッドのフォルダを _ops/threads/ から _ops/archive/threads/ へ移す（アーカイブから戻すこともできる）。ユーザーが「アーカイブ」という言葉で指示したときだけ使う。「閉じて」「終わり」「終わった」「完了」「片付けて」などはアーカイブの指示ではない（セッションを閉じる handoff）。
---

# archive-thread

スレッドのフォルダを `_ops/archive/threads/` へ移して、一覧（`_ops/threads/`）から外す。移したスレッドは kickoff・sync・`check.py` の対象から外れる。

## 0. 使ってよいとき

- ユーザーが**「アーカイブ」という言葉で**指示したときだけ使う（「アーカイブして」「アーカイブに移して」「アーカイブから戻して」など）。
- 「閉じて」「終わり」「終わった」「完了」「片付けて」「もう使わない」などは、アーカイブの指示として扱わない。セッションを閉じる言葉なので handoff を使う。アーカイブしたいのか迷っても、AI から尋ねたり提案したりしない（いつアーカイブするかは人間が決める）。
- アーカイブは STATE.jsonl などの記録を書き換えない。handoff の代わりにもならない。

## 1. 対象を決める

- ユーザーがスレッドIDを挙げたら、それを使う。挙げなければ、今のスレッドを対象にしてよいか、スレッドIDと `title` を見せて確かめる。今のスレッドが無ければ、`grep -H '"type":"meta"' _ops/threads/*/*-STATE.jsonl` の一覧を見せて尋ねる（推測で選ばない）。
- 複数のスレッドを挙げられたら、1つずつ 2〜3 を行う。
- `_ops/threads/<thread-id>/` が無ければ止めて伝える（`_ops/archive/threads/` に既にあるなら、そう伝える）。

## 2. 残っているものを確かめる

次を調べて、残っているものを一覧にする。全文は読まず、grep で該当行だけを見る。

- `_ops/threads/<thread-id>/<thread-id>-STATE.jsonl`:
  - 残っている task（`"type":"task"` の行。`status` ごとの件数と `doing`・`next` の `title`）
  - `promote` 付きの note（移行先に書かずにアーカイブすると、知見が埋もれる）
  - prop の `pr`（マージ済みかは AI が決めない。人間に確かめてもらう）・`worktree`・`branch`
- `<thread-id>-REVIEW.jsonl` の未解決の指摘（`grep -E '"status":"(open|doing|hold)"'`）
- `<thread-id>-HUMAN.md` に残っている項目

## 3. 確認を取って移す

- 2 の一覧と、移す先（`_ops/archive/threads/<thread-id>/`）をユーザーに見せ、**アーカイブしてよいか確認を取る**。残っているものがあっても、移すかどうかはユーザーが決める。
  - `promote` 付きの note があれば、先に移行するかを尋ねる（handoff の「3. note を刈り取る」と同じく、承認された分だけ移行する）。
- 承認されたら、フォルダごと（`work/` も含めて）移す。中身は書き換えない。
  `mv _ops/threads/<thread-id> _ops/archive/threads/<thread-id>`（ワークスペースを git で管理していれば `git mv`）
- `_ops/archive/threads/<thread-id>/` が既にあれば、上書きせずに止めて伝える。
- ワークツリー・ブランチ・`_ops/work/` のフォルダは消さない。prop に `worktree` や `branch` があれば、片付けるかは人間が決めることとして報告に添える。

## 4. 報告

移したスレッドと、残っていたもの（あれば）を2〜3行で伝える。

## アーカイブから戻す

「アーカイブから戻して」と言われたら、1 と同じく対象を確かめてから、`_ops/archive/threads/<thread-id>` を `_ops/threads/<thread-id>` へ移す（`_ops/threads/` に同じIDがあれば止める）。戻したら `python _ops/schema/check.py <thread-id>` を実行し、`ERROR` があれば伝える（アーカイブ中は確かめていないので、書式が古いことがある）。作業を始めるのは kickoff から。
