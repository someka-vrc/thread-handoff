import * as assert from "node:assert/strict";
import { loadThreads } from "../../core/threads";
import { fixture } from "./helpers";

suite("loadThreads", () => {
  test("スレッドとアーカイブを読む", async () => {
    const loaded = await loadThreads(fixture("sample"));
    const ids = loaded.map((l) => `${l.thread.archived ? "a:" : ""}${l.thread.id}`);
    assert.deepEqual(ids, ["broken", "bugfix-123", "empty-dir", "feat-login", "legacy", "a:old-thread"]);
  });

  test("prop を kind どおりに読む", async () => {
    const t = (await loadThreads(fixture("sample"))).find((l) => l.thread.id === "feat-login")!.thread;
    assert.equal(t.title, "ログイン画面の刷新");
    assert.equal(t.format, "jsonl");
    assert.deepEqual(
      t.props.map((p) => [p.line, p.group, p.kind, p.name, p.value, p.exists]),
      [
        [2, "impl", "branch", undefined, "feat/login", undefined],
        [3, "impl", "worktree", undefined, "repos/app.worktrees/feat-login", "dir"],
        [4, "impl", "pr", undefined, "https://github.com/example/app/pull/7", undefined],
        [5, undefined, "ticket", undefined, "https://example.com/issues/42", undefined],
        [6, undefined, "path", "設計書", "repos/app/docs/design.md", "file"],
      ],
    );
    assert.deepEqual(t.problems, []);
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

  test("見つからないワークツリーは exists が無い。値の見た目からは推測しない", async () => {
    const t = (await loadThreads(fixture("sample"))).find((l) => l.thread.id === "bugfix-123")!.thread;
    const wt = t.props.find((p) => p.kind === "worktree")!;
    assert.equal(wt.exists, undefined);
    assert.ok(wt.resolvedPath?.endsWith("bugfix-123"));
    // branch の fix/list-layout は / を含むがパスとして扱わない
    const branch = t.props.find((p) => p.kind === "branch")!;
    assert.equal(branch.resolvedPath, undefined);
  });

  test("meta に古いキーがあれば問題として出し、値は表示しない", async () => {
    const t = (await loadThreads(fixture("sample"))).find((l) => l.thread.id === "old-thread")!.thread;
    assert.deepEqual(t.props, []);
    assert.equal(t.problems.length, 1);
    assert.match(t.problems[0], /ticket/);
    assert.match(t.problems[0], /v1\.2\.0-to-v1\.3\.0/);
  });

  test("壊れた行があっても残りを読む", async () => {
    const t = (await loadThreads(fixture("sample"))).find((l) => l.thread.id === "broken")!.thread;
    assert.deepEqual(t.tasks.map((x) => x.id), ["002"]);
    // URL でない pr は読まない。note・task より後の prop は読むが問題にする
    assert.deepEqual(t.props.map((p) => [p.line, p.kind]), [
      [2, "worktree"],
      [6, "branch"],
    ]);
    assert.equal(t.problems.length, 3);
    assert.match(t.problems[0], /3 行目.*URL でない/);
    assert.match(t.problems[1], /4 行目/);
    assert.match(t.problems[2], /6 行目.*meta の直後/);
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
