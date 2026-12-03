import * as assert from "node:assert/strict";
import { searchThreads } from "../../core/search";
import { loadThreads, type LoadedThread } from "../../core/threads";
import { makeSnippet } from "../../core/text";
import { fixture } from "./helpers";

suite("searchThreads", () => {
  let threads: LoadedThread[];
  suiteSetup(async () => {
    threads = await loadThreads(fixture("sample"));
  });
  const ids = (q: string) => searchThreads(threads, q).map((r) => r.thread.id);

  test("空なら全件", () => {
    assert.equal(ids("").length, threads.length);
    assert.equal(ids("   ").length, threads.length);
  });

  test("STATE・log・REVIEW のそれぞれでヒットする", () => {
    assert.deepEqual(ids("入力チェック"), ["feat-login"]); // STATE
    assert.deepEqual(ids("Cookie"), ["feat-login"]); // log
    assert.deepEqual(ids("64 のはず"), ["feat-login"]); // REVIEW
  });

  test("キー名にはヒットしない（JSON として読めない行だけは生のまま照合する）", () => {
    assert.deepEqual(ids("status"), ["broken"]);
    assert.deepEqual(ids("waitingOn"), []);
  });

  test("空白区切りは AND（行をまたいでよい）", () => {
    assert.deepEqual(ids("Cookie 桁数"), ["feat-login"]);
    assert.deepEqual(ids("Cookie Safari"), []);
  });

  test("大文字・小文字と全角・半角を区別しない", () => {
    assert.deepEqual(ids("cookie"), ["feat-login"]);
    assert.deepEqual(ids("ＣＯＯＫＩＥ"), ["feat-login"]);
  });

  test("旧形式の Markdown も検索する", () => {
    assert.deepEqual(ids("safari"), ["bugfix-123", "legacy"]);
  });

  test("ヒット行の位置と抜粋", () => {
    const r = searchThreads(threads, "Cookie")[0];
    assert.deepEqual(
      r.hits.map((h) => [h.file, h.line]),
      [["log", 1]],
    );
    assert.match(r.hits[0].snippet, /Cookie/);
    assert.doesNotMatch(r.hits[0].snippet, /"decision"/);
  });

  test("アーカイブも対象", () => {
    assert.deepEqual(ids("完了済み"), ["old-thread"]);
  });

  test("スレッドIDでもヒットする", () => {
    assert.deepEqual(ids("empty-dir"), ["empty-dir"]);
  });
});

suite("makeSnippet", () => {
  test("長い行は一致箇所の周りを切り出す", () => {
    const text = "あ".repeat(100) + "目印" + "い".repeat(100);
    const s = makeSnippet(text, ["目印"], 40);
    assert.ok(s.includes("目印"));
    assert.ok(s.startsWith("…") && s.endsWith("…"));
  });
});
