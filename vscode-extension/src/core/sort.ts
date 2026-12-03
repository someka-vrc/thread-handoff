import type { Thread } from "./types";

export type SortKey = "id" | "created" | "modified";
export type SortOrder = "asc" | "desc";

export interface SortSpec {
  key: SortKey;
  order: SortOrder;
}

export const DEFAULT_SORT: SortSpec = { key: "id", order: "asc" };

export const SORT_KEY_LABELS: Record<SortKey, string> = {
  id: "ID",
  created: "作成日",
  modified: "更新日",
};

export const SORT_ORDER_LABELS: Record<SortOrder, string> = {
  asc: "昇順",
  desc: "降順",
};

export const ALL_SORTS: SortSpec[] = (["id", "created", "modified"] as SortKey[]).flatMap((key) =>
  (["asc", "desc"] as SortOrder[]).map((order) => ({ key, order })),
);

export function sortLabel(s: SortSpec): string {
  return `${SORT_KEY_LABELS[s.key]} ${s.order === "asc" ? "↑" : "↓"}`;
}

export function isSortSpec(v: unknown): v is SortSpec {
  const o = v as SortSpec | undefined;
  return !!o && ["id", "created", "modified"].includes(o.key) && ["asc", "desc"].includes(o.order);
}

const collator = new Intl.Collator("ja", { numeric: true, sensitivity: "base" });

function compareBy(key: SortKey, a: Thread, b: Thread): number {
  switch (key) {
    case "id":
      return collator.compare(a.id, b.id);
    case "created":
      return a.createdAt - b.createdAt;
    case "modified":
      return a.modifiedAt - b.modifiedAt;
  }
}

/** スレッドを並べ替える（元の配列は変えない）。同じ値なら ID の昇順 */
export function sortByThread<T extends { thread: Thread }>(items: readonly T[], spec: SortSpec): T[] {
  const sign = spec.order === "asc" ? 1 : -1;
  return [...items].sort(
    (a, b) => sign * compareBy(spec.key, a.thread, b.thread) || collator.compare(a.thread.id, b.thread.id),
  );
}

/** 一覧に出す日時（YYYY-MM-DD HH:mm、ローカル時刻） */
export function formatDate(ms: number): string {
  if (!ms) {
    return "-";
  }
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
