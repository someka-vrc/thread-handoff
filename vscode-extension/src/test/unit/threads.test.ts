import * as assert from "node:assert/strict";
import { loadThreads } from "../../core/threads";
import { fixture } from "./helpers";

suite("loadThreads", () => {
  test("スレッドとアーカイブを読む", async () => {
    const loaded = await loadThreads(fixture("sample"));
    const ids = loaded.map((l) => `${l.thread.archived ? "a:" : ""}${l.thread.id}`);
    assert.deepEqual(ids, ["broken", "bugfix-123", "empty-dir", "feat-login", "legacy", "a:old-thread"]);
  });

  test("meta の値を種類分けする", async () => {
    const t = (await loadThreads(fixture("sample"))).find((l) => l.thread.id === "feat-login")!.thread;
    assert.equal(t.title, "ログイン画面の刷新");
    assert.equal(t.format, "jsonl");
    const kinds = Object.fromEntries(t.meta.map((m) => [m.key, m.kind]));
    assert.deepEqual(kinds, { ticket: "url", branch: "text", worktree: "dir", pr: "url", design: "file" });
    assert.deepEqual(
      t.tasks.map((x) => [x.id, x.status, x.waitingOn]),
      [
        ["001", "doing", undefined],
        ["002", "next", "client"],
        ["003", "later", undefined],
      ],
    );
    assert.equal(t.openReviews, 1);
    assert.ok(t.createdAt > 0);
    assert.ok(t.modifiedAt >= t.createdAt || t.modifiedAt > 0);
    assert.deepEqual(Object.keys(t.files).filter((k) => t.files[k as keyof typeof t.files]).sort(), [
      "human",
      "log",
      "review",
      "reviewPending",
      "state",
    ]);
  });

  test("見つからないワークツリーは missingPath", async () => {
    const t = (await loadThreads(fixture("sample"))).find((l) => l.thread.id === "bugfix-123")!.thread;
    assert.equal(t.meta.find((m) => m.key === "worktree")!.kind, "missingPath");
    assert.equal(t.meta.find((m) => m.key === "ticket")!.kind, "text");
  });

  test("壊れた行があっても残りを読む", async () => {
    const t = (await loadThreads(fixture("sample"))).find((l) => l.thread.id === "broken")!.thread;
    assert.deepEqual(t.tasks.map((x) => x.id), ["002"]);
    assert.equal(t.problems.length, 1);
    assert.match(t.problems[0], /2 行目/);
  });

  test("旧形式と STATE なし", async () => {
    const loaded = await loadThreads(fixture("sample"));
    const legacy = loaded.find((l) => l.thread.id === "legacy")!.thread;
    assert.equal(legacy.format, "legacy");
    assert.equal(legacy.title, undefined);
    const empty = loaded.find((l) => l.thread.id === "empty-dir")!.thread;
    assert.equal(empty.format, "noState");
  });
});
