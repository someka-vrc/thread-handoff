import * as assert from "node:assert/strict";
import * as path from "node:path";
import { parseProp, type StatFn } from "../../core/props";
import { groupProps } from "../../core/propView";
import type { Prop } from "../../core/types";

const root = path.resolve("/ws");
const stat: StatFn = async (p) => (p.endsWith("dir") ? "dir" : p.endsWith(".md") ? "file" : undefined);

async function ok(v: Record<string, unknown>): Promise<Prop> {
  const r = await parseProp({ type: "prop", ...v }, 2, root, stat);
  assert.ok(r.ok, r.ok ? "" : r.problem);
  return r.prop;
}

async function ng(v: Record<string, unknown>): Promise<string> {
  const r = await parseProp({ type: "prop", ...v }, 2, root, stat);
  assert.ok(!r.ok);
  return r.problem;
}

suite("parseProp", () => {
  test("パスの kind だけ解決して存在を調べる", async () => {
    const wt = await ok({ kind: "worktree", value: "repos/a-dir" });
    assert.equal(wt.resolvedPath, path.resolve(root, "repos/a-dir"));
    assert.equal(wt.exists, "dir");
    const file = await ok({ kind: "path", name: "メモ", value: "x.md" });
    assert.equal(file.exists, "file");
    assert.equal(file.name, "メモ");
    const missing = await ok({ kind: "path", value: "nothing" });
    assert.equal(missing.exists, undefined);
    assert.ok(missing.resolvedPath);
  });

  test("branch・text は見た目がパスでもパスにしない", async () => {
    const b = await ok({ group: "impl", kind: "branch", value: "feat/a-dir" });
    assert.equal(b.resolvedPath, undefined);
    assert.equal(b.group, "impl");
    const t = await ok({ kind: "text", value: "/abs/like" });
    assert.equal(t.resolvedPath, undefined);
  });

  test("kind と値が合わないものは読まない", async () => {
    assert.match(await ng({ kind: "pr", value: "PR-1" }), /URL でない/);
    assert.match(await ng({ kind: "ticket", value: "BUG-1" }), /URL でない/);
    assert.match(await ng({ kind: "worktree", value: "https://example.com" }), /URL/);
    assert.match(await ng({ kind: "folder", value: "x" }), /kind/);
    assert.match(await ng({ value: "x" }), /kind/);
    assert.match(await ng({ kind: "text" }), /value が無い/);
    assert.match(await ng({ kind: "text", value: "x", label: "y" }), /知らないキー（label）/);
  });
});

suite("groupProps", () => {
  const p = (line: number, kind: Prop["kind"], group?: string, name?: string): Prop => ({ line, kind, group, name, value: `v${line}` });

  test("同じ group は1行に、group なしは1つで1行（最初に出てきた順）", () => {
    const rows = groupProps([
      p(2, "branch", "docs"),
      p(3, "ticket"),
      p(4, "branch", "impl"),
      p(5, "worktree", "docs"),
      p(6, "path", undefined, "メモ"),
      p(7, "pr", "impl"),
    ]);
    assert.deepEqual(
      rows.map((r) => [r.label, r.props.map((x) => x.line)]),
      [
        ["docs", [2, 5]],
        ["ticket", [3]],
        ["impl", [4, 7]],
        ["メモ", [6]],
      ],
    );
  });

  test("group なしの pr の見出しは PR", () => {
    assert.equal(groupProps([p(2, "pr")])[0].label, "PR");
  });
});
