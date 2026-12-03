import * as assert from "node:assert/strict";
import { findWorkspaceRoot, findWorkspaceRoots } from "../../core/locator";
import { fixture } from "./helpers";

suite("locator", () => {
  test("ワークスペースのルートそのもの", async () => {
    assert.equal(await findWorkspaceRoot(fixture("sample")), fixture("sample"));
  });

  test("子フォルダから親を辿って見つける", async () => {
    assert.equal(await findWorkspaceRoot(fixture("sample", "repos", "app", "docs")), fixture("sample"));
  });

  test("無関係なフォルダでは見つからない", async () => {
    assert.equal(await findWorkspaceRoot(fixture("unrelated")), undefined);
  });

  test("複数のフォルダが同じルートなら1つにまとめる", async () => {
    const roots = await findWorkspaceRoots([
      fixture("sample", "repos", "app"),
      fixture("sample"),
      fixture("unrelated"),
    ]);
    assert.deepEqual(roots, [fixture("sample")]);
  });
});
