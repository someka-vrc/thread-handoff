import * as assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import Mocha from "mocha";
import * as vscode from "vscode";
import type { TestApi } from "../../extension";
import type { Node } from "../../vscode/tree";

async function waitFor<T>(fn: () => T | undefined | false, ms = 10000): Promise<T> {
  const start = Date.now();
  for (;;) {
    const v = fn();
    if (v) {
      return v;
    }
    if (Date.now() - start > ms) {
      throw new Error("timeout");
    }
    await new Promise((r) => setTimeout(r, 50));
  }
}

function tests(): void {
  const expectState = process.env.TH_EXPECT!;
  let api: TestApi;

  suiteSetup(async () => {
    const ext = vscode.extensions.getExtension<TestApi>("someka-vrc.thread-handoff-navigator")!;
    api = await ext.activate();
    await waitFor(() => api.store.status !== "loading");
  });

  test(`状態が ${expectState}`, () => {
    assert.equal(api.store.status, expectState);
  });

  if (expectState === "notWorkspace") {
    test("ワークスペース外のメッセージを出す", () => {
      assert.match(api.tree.message(), /thread-handoff ワークスペース内ではありません/);
      assert.deepEqual(api.tree.getChildren(), []);
    });
    return;
  }

  test("ルートは _ops/threads がある親フォルダ", () => {
    assert.equal(api.store.roots[0].toLowerCase(), process.env.TH_ROOT!.toLowerCase());
  });

  test("ツリーにスレッドとアーカイブが並ぶ", () => {
    const top = api.tree.getChildren();
    const labels = top.map((n) => api.tree.getTreeItem(n).label);
    assert.deepEqual(labels, [
      "壊れた行を含むスレッド",
      "一覧画面の表示崩れ",
      "empty-dir",
      "ログイン画面の刷新",
      "legacy",
      "アーカイブ (1)",
    ]);
  });

  test("スレッドの子に id・prop の行・ファイルが出る", () => {
    const login = api.tree.getChildren().find((n) => n.type === "thread" && n.result.thread.id === "feat-login")!;
    const children = api.tree.getChildren(login);
    const items = children.map((n) => api.tree.getTreeItem(n));
    assert.deepEqual(
      items.map((i) => [i.label, i.description, i.contextValue]),
      [
        ["id", "feat-login", "threadId"],
        ["impl", "feat/login  worktree  PR", "propRow hasUrl hasDir"],
        ["ticket", "https://example.com/issues/42", "propRow hasUrl"],
        ["設計書", "repos/app/docs/design.md", "propRow hasFile"],
        ["ファイル", undefined, "threadFiles"],
      ],
    );
    const files = api.tree.getChildren(children[children.length - 1]);
    assert.deepEqual(
      files.map((n) => api.tree.getTreeItem(n).label),
      ["STATE", "log", "REVIEW", "HUMAN", "未解決一覧"],
    );
  });

  test("並び替えるとツリーの順が変わる", () => {
    const ids = () =>
      api.tree
        .getChildren()
        .filter((n): n is Extract<Node, { type: "thread" }> => n.type === "thread")
        .map((n) => n.result.thread.id);
    const before = api.store.sort;
    try {
      api.store.setSort({ key: "id", order: "desc" });
      assert.deepEqual(ids(), ["legacy", "feat-login", "empty-dir", "bugfix-123", "broken"]);
      api.store.setSort({ key: "modified", order: "desc" });
      const times = api.tree
        .getChildren()
        .filter((n): n is Extract<Node, { type: "thread" }> => n.type === "thread")
        .map((n) => n.result.thread.modifiedAt);
      assert.deepEqual(times, [...times].sort((a, b) => b - a));
    } finally {
      api.store.setSort(before);
    }
  });

  test("絞り込むとヒット行が子に出て、開くと該当行が選ばれる", async () => {
    api.setQuery("Cookie");
    try {
      const top = api.tree.getChildren();
      assert.equal(top.length, 1);
      const hits = api.tree.getChildren(top[0]).filter((n): n is Extract<Node, { type: "hit" }> => n.type === "hit");
      assert.equal(hits.length, 1);
      const item = api.tree.getTreeItem(hits[0]);
      assert.equal(item.label, "log:1");
      await vscode.commands.executeCommand(item.command!.command, ...(item.command!.arguments ?? []));
      const editor = await waitFor(() => vscode.window.activeTextEditor);
      assert.equal(path.basename(editor.document.fileName), "feat-login-log.jsonl");
      assert.equal(editor.selection.active.line, 0);
    } finally {
      api.setQuery("");
    }
  });

  test("prop のファイルをエディタで開く", async () => {
    const login = api.tree.getChildren().find((n) => n.type === "thread" && n.result.thread.id === "feat-login")!;
    const design = api.tree.getChildren(login).find((n) => n.type === "row" && n.row.label === "設計書")!;
    await vscode.commands.executeCommand("threadHandoff.openInEditor", design);
    const editor = await waitFor(() =>
      vscode.window.activeTextEditor?.document.fileName.endsWith("design.md") ? vscode.window.activeTextEditor : undefined,
    );
    assert.ok(editor);
  });

  test("エディタの一覧と下部パネルを開ける", async () => {
    await vscode.commands.executeCommand("threadHandoff.openEditor");
    await waitFor(() =>
      vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((t) => t.label === "Thread Handoff"),
    );
    await vscode.commands.executeCommand("threadHandoff.showPanel");
  });

  test("ファイルを足すと読み直す", async () => {
    const dir = path.join(process.env.TH_ROOT!, "_ops", "threads", "zz-watch");
    await fs.mkdir(dir, { recursive: true });
    try {
      await fs.writeFile(path.join(dir, "zz-watch-STATE.jsonl"), '{"type":"meta","thread":"zz-watch","title":"監視の確認"}\n');
      await waitFor(() => api.store.search("監視の確認").length === 1, 8000);
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });
}

export function run(): Promise<void> {
  const mocha = new Mocha({ ui: "tdd", timeout: 20000, color: false });
  mocha.suite.emit("pre-require", globalThis, "suite", mocha);
  suite(`thread-handoff (${process.env.TH_EXPECT})`, tests);
  return new Promise((resolve, reject) => {
    mocha.run((failures) => (failures > 0 ? reject(new Error(`${failures} 件失敗`)) : resolve()));
  });
}
