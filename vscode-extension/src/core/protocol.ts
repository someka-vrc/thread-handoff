import type { SortSpec } from "./sort";
import type { MetaEntry, MetaValueKind, SearchFileKind, SearchHit, ThreadFileKind, Thread, ThreadFormat, ThreadSearchResult } from "./types";

/** スレッドを一意に指すキー（ルート・アーカイブか・ID） */
export function threadKey(t: { root: string; archived: boolean; id: string }): string {
  return `${t.root}|${t.archived ? "archive" : "active"}|${t.id}`;
}

/** 拡張 → webview に渡すスレッド（表示に要るものだけ。パスの実体は渡さない） */
export interface ThreadDto {
  key: string;
  id: string;
  title?: string;
  archived: boolean;
  format: ThreadFormat;
  meta: { key: string; value: string; kind: MetaValueKind }[];
  counts: { doing: number; next: number; later: number; waiting: number };
  doing: { id: string; title: string; waitingOn?: string }[];
  openReviews: number;
  files: ThreadFileKind[];
  problems: string[];
  hits: SearchHit[];
  createdAt: number;
  modifiedAt: number;
}

export interface RootDto {
  root: string;
  threads: ThreadDto[];
}

export type ViewState =
  | { kind: "loading" }
  | { kind: "noFolder" }
  | { kind: "notWorkspace" }
  | { kind: "ready"; roots: RootDto[]; query: string; total: number; matched: number; sort: SortSpec };

export type ToWebview = { type: "state"; state: ViewState; layout: "panel" | "editor" };

export type OpenHow = "browser" | "explorer" | "window" | "editor" | "copy";

export type FromWebview =
  | { type: "ready"; query: string }
  | { type: "search"; query: string }
  | { type: "refresh" }
  | { type: "sort"; sort: SortSpec }
  | { type: "openMeta"; thread: string; key: string; how: OpenHow }
  | { type: "openThreadDir"; thread: string; how: "explorer" | "window" }
  | { type: "openFile"; thread: string; file: ThreadFileKind | SearchFileKind; line?: number };

/** 表示用の meta。スレッドIDを先頭に「id」として足す（タイトルの横に並べると見切れるため） */
export function displayMeta(t: Thread): MetaEntry[] {
  return [{ key: "id", value: t.id, kind: "text" }, ...t.meta];
}

/** 表示用の meta から key で探す（同じ key なら先頭のもの） */
export function findDisplayMeta(t: Thread, key: string): MetaEntry | undefined {
  return displayMeta(t).find((m) => m.key === key);
}

export function toDto(r: ThreadSearchResult): ThreadDto {
  const t = r.thread;
  const count = (s: string) => t.tasks.filter((x) => x.status === s).length;
  return {
    key: threadKey(t),
    id: t.id,
    title: t.title,
    archived: t.archived,
    format: t.format,
    meta: displayMeta(t).map((m) => ({ key: m.key, value: m.value, kind: m.kind })),
    counts: {
      doing: count("doing"),
      next: count("next"),
      later: count("later"),
      waiting: t.tasks.filter((x) => x.waitingOn).length,
    },
    doing: t.tasks
      .filter((x) => x.status === "doing")
      .map((x) => ({ id: x.id, title: x.title, waitingOn: x.waitingOn })),
    openReviews: t.openReviews,
    files: (Object.keys(t.files) as ThreadFileKind[]).filter((k) => t.files[k]),
    problems: t.problems,
    hits: r.hits,
    createdAt: t.createdAt,
    modifiedAt: t.modifiedAt,
  };
}

export const FILE_LABELS: Record<ThreadFileKind, string> = {
  state: "STATE",
  log: "log",
  review: "REVIEW",
  human: "HUMAN",
  reviewPending: "未解決一覧",
};
