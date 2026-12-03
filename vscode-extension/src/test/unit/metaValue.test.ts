import * as assert from "node:assert/strict";
import * as path from "node:path";
import { classifyMetaValue, type StatFn } from "../../core/metaValue";

const root = path.resolve("/ws");
const existing = new Map<string, "dir" | "file">([
  [path.resolve(root, "repos/app"), "dir"],
  [path.resolve(root, "repos/app/README.md"), "file"],
  [path.resolve("D:/abs/dir"), "dir"],
]);
const stat: StatFn = async (p) => existing.get(p);

suite("classifyMetaValue", () => {
  const kind = async (key: string, value: string) => (await classifyMetaValue(key, value, root, stat)).kind;

  test("URL", async () => {
    assert.equal(await kind("ticket", "https://example.com/issues/1"), "url");
    assert.equal(await kind("pr", "http://example.com/pull/2"), "url");
  });

  test("ワークスペースからの相対パス", async () => {
    const e = await classifyMetaValue("worktree", "repos/app", root, stat);
    assert.equal(e.kind, "dir");
    assert.equal(e.resolvedPath, path.resolve(root, "repos/app"));
    assert.equal(await kind("doc", "repos/app/README.md"), "file");
  });

  test("絶対パス", async () => {
    assert.equal(await kind("x", "D:/abs/dir"), "dir");
    assert.equal(await kind("x", "D:/nowhere"), "missingPath");
  });

  test("パスを示すキーで見つからなければ missingPath", async () => {
    assert.equal(await kind("worktree", "repos/app.worktrees/none"), "missingPath");
  });

  test("ブランチ名・チケット番号は text", async () => {
    assert.equal(await kind("branch", "feat/login"), "text");
    assert.equal(await kind("branch", "main"), "text");
    assert.equal(await kind("ticket", "BUG-123"), "text");
  });
});
