import * as assert from "node:assert/strict";
import { formatDate, sortByThread, type SortSpec } from "../../core/sort";
import type { Thread } from "../../core/types";

function thread(id: string, createdAt: number, modifiedAt: number): { thread: Thread } {
  return {
    thread: {
      root: "/ws",
      id,
      dir: `/ws/_ops/threads/${id}`,
      archived: false,
      format: "jsonl",
      props: [],
      tasks: [],
      openReviews: 0,
      files: {},
      problems: [],
      createdAt,
      modifiedAt,
    },
  };
}

suite("sortByThread", () => {
  const items = [thread("b", 300, 100), thread("a10", 100, 300), thread("a2", 200, 200), thread("c", 200, 300)];
  const ids = (spec: SortSpec) => sortByThread(items, spec).map((x) => x.thread.id);

  test("ID（数字は数として比べる）", () => {
    assert.deepEqual(ids({ key: "id", order: "asc" }), ["a2", "a10", "b", "c"]);
    assert.deepEqual(ids({ key: "id", order: "desc" }), ["c", "b", "a10", "a2"]);
  });

  test("作成日（同じなら ID の昇順）", () => {
    assert.deepEqual(ids({ key: "created", order: "asc" }), ["a10", "a2", "c", "b"]);
    assert.deepEqual(ids({ key: "created", order: "desc" }), ["b", "a2", "c", "a10"]);
  });

  test("更新日", () => {
    assert.deepEqual(ids({ key: "modified", order: "asc" }), ["b", "a2", "a10", "c"]);
    assert.deepEqual(ids({ key: "modified", order: "desc" }), ["a10", "c", "a2", "b"]);
  });

  test("元の配列は変えない", () => {
    sortByThread(items, { key: "id", order: "desc" });
    assert.deepEqual(items.map((x) => x.thread.id), ["b", "a10", "a2", "c"]);
  });
});

suite("formatDate", () => {
  test("日時の書式", () => {
    assert.equal(formatDate(new Date(2026, 0, 2, 3, 4).getTime()), "2026-01-02 03:04");
    assert.equal(formatDate(0), "-");
  });
});
