# Thread Handoff Navigator

thread-handoff（このリポジトリのルートの README.md）のワークスペースで、スレッドが増えても目的のフォルダ・リポジトリ・チケット・PR にすぐ辿り着くための VS Code 拡張。記録は読むだけで、書き換えない。

VS Code 1.146 以上。thread-handoff v1.3.0 以降の STATE.jsonl（紐付けを prop の行に書く形式）を読む。

## 入れ方

Marketplace には出していない。`.vsix` を作って入れる（Node と yarn v1 が要る）。

```bash
yarn install
yarn vsix
code --install-extension thread-handoff-navigator-<バージョン>.vsix
```

## できること

- 全スレッド（`_ops/threads/` と `_ops/archive/threads/`）を一覧し、STATE.jsonl の prop（紐付け）をスレッドごとに出す
  - 見出しは `title`。スレッドIDは見出しの横だと見切れるので、先頭の行に `id: …` として出す。この行にスレッドのフォルダを開くボタンを置く
  - `group` が同じ prop は1行にまとめる（例: `impl: feat/login  worktree [VS Code][エクスプローラー]  PR [ブラウザ]`）。group の無い prop は1つで1行で、見出しは `name`（無ければ kind）
  - 開くボタンはアイコンで、常に出ている（サイドバーのツリーは VS Code の仕様で、マウスを載せたときだけ出る）
  - 文字（ブランチ名・パス・URL など）はクリックでコピー
- STATE.jsonl に問題があれば警告を出す（壊れた行、kind と値が合わない prop、v1.2.0 までの `meta` の属性など）。v1.2.0 までの `meta` の属性は表示しない（移行ガイド: リポジトリの `docs/migration/v1.2.0-to-v1.3.0.md`）
- 検索語での絞り込み。STATE・log・REVIEW の**値**（キー名は対象外）を見て、空白区切りの全語を含むスレッドを残す（AND。語は別々の行にあってもよい）。大文字・小文字、全角・半角は区別しない。ヒットした行をクリックすると、その行を開く
- 並び替え（ID・作成日・更新日 × 昇順・降順）。全ビューで共通で、次回の起動にも引き継ぐ
  - 作成日はスレッドのフォルダの作成日時
  - 更新日は、フォルダと直下のファイル（STATE・log・REVIEW・HUMAN など）のうち最も新しい更新日時。フォルダ自体の更新日時は直下のファイルの追加・削除でしか変わらず、STATE を書き換えても動かないため
  - 日付で並べているときは、各スレッドにその日時を出す
- スレッドのファイル（STATE / log / REVIEW / HUMAN / 未解決一覧）を開く
- ファイルの変更を監視して自動で読み直す（手動の再読み込みボタンもある）

## 3つの UI

好みの場所で使えるよう、3か所に用意した。いずれもビューのタイトルのボタンから行き来できる。

| 場所 | 中身 | 向いている使い方 |
| --- | --- | --- |
| サイドバー（アクティビティバーの「Thread Handoff」） | ネイティブのツリー。スレッド → 検索ヒット / id と prop の行 / ファイル。項目にマウスを載せると開くボタンが出る（1行に同じ種類が複数あれば選ぶ）。虫眼鏡で絞り込み、番号付きリストのアイコンで並び替え | エクスプローラーと並べて常に出しておく |
| 下部パネル（「Thread Handoff」タブ） | webview の一覧。上の検索欄で入力しながら絞り込み、横のドロップダウンで並び替える。幅が広いと1スレッド1行の表、狭いと縦積み | ターミナルと切り替えながら探す |
| エディタ（コマンド「Thread Handoff: エディタで一覧を開く」） | webview のカード一覧（パネルと同じ中身を格子状に） | スレッドを俯瞰する・広い画面で見比べる |

下部パネルのビューは、サイドバーやセカンダリサイドバーへドラッグしても使える（幅に合わせて表示が変わる）。

## ワークスペースの見つけ方

開いているフォルダから親へ辿り、最初に `_ops/threads/` がある所をワークスペースのルートとする。`repos/<project>` などの子フォルダで VS Code を開いても動く。見つからなければ「ここは thread-handoff ワークスペース内ではありません」と出す。

prop のパスは、VS Code で開いたフォルダではなく、このワークスペースのルートから解決する。

### prop の扱い

値の型は `kind` で決まり、拡張は値から推測しない。

| kind | 扱い | ボタン |
| --- | --- | --- |
| `branch`・`text` | 文字列 | （クリックでコピー） |
| `worktree`・`path` | ワークスペースのルートで解決したパス | フォルダ: 新しい VS Code ウィンドウ・エクスプローラー / ファイル: エディタ・エクスプローラー / 見つからない: 警告表示 |
| `pr`・`ticket`・`url` | URL | ブラウザ |

URL の kind の値が URL でない、パスの kind の値が URL、知らない kind などの prop は表示せず、警告に出す。

## 開発

Node 20 以上と yarn（v1）を使う。

```powershell
yarn install
yarn compile      # 型チェック + lint + esbuild
yarn test:unit    # vscode に依存しない部分の単体テスト（mocha / tdd）
yarn test:vscode  # 統合テスト（拡張機能ホストで、ルート・子フォルダ・無関係なフォルダの3通りを開いて確かめる）
yarn vsix         # .vsix を作る
```

統合テストは既定で VS Code の stable をダウンロードする。インストール済みのものを使うなら、環境変数 `VSCODE_EXECUTABLE` に `Code.exe` のパスを入れる:

```powershell
$env:VSCODE_EXECUTABLE = "$env:LOCALAPPDATA/Programs/Microsoft VS Code/Code.exe"; yarn test:vscode
```

F5 で拡張機能ホストを起動する。起動構成は3つ:

- `Run: fixture ワークスペース` … `fixtures/workspaces/sample` を開く
- `Run: 子フォルダ（repos/app）` … 子フォルダから親を辿る確認
- `Run: 無関係なフォルダ` … ワークスペース外の表示の確認

### 構成

- `src/core/` … vscode に依存しないロジック（ルート探索・読み込み・prop の読み込みとまとめ・検索・webview とのメッセージ型）。単体テストの対象
- `src/vscode/` … ストア（読み込みと監視）、ツリー、webview のホスト、開く操作
- `src/test/unit/` … 単体テスト / `src/test/vscode/` … 統合テスト
- `src/webview/` … webview 側のスクリプト（DOM を textContent で組み立てる。innerHTML は使わない）
- `media/webview.css` … テーマの CSS 変数だけで色を決める
- `dist/codicons/` … webview のアイコン。ビルド時に `@vscode/codicons` からコピーする（vsix は node_modules を含めないため）
- `fixtures/workspaces/` … 単体テストと F5 用のワークスペース

### 権限まわり

- 読むだけでコードを実行しないので、制限モード（信頼していないフォルダ）でも動く（`untrustedWorkspaces.supported: true`）
- ローカルのファイルを Node の fs で読むので、仮想ワークスペース（vscode.dev など）には対応しない
- ルートが開いたフォルダの外（親）にあっても、ファイル監視は `RelativePattern` で行う
