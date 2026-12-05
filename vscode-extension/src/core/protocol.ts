import type { SortSpec } from "./sort";
import { groupProps } from "./propView";
import type { Prop, PropKind, SearchFileKind, SearchHit, ThreadFileKind, Thread, ThreadFormat, ThreadSearchResult } from "./types";

/** スレッドを一意に指すキー（ルート・アーカイブか・ID） */
export function threadKey(t: { root: string; archived: boolean; id: string }): string {
  return `${t.root}|${t.archived ? "archive" : "active"}|${t.id}`;
}

/** 拡張 → webview に渡す prop（解決した絶対パスは渡さない） */
export interface PropDto {
  line: number;
  kind: PropKind;
  name?: string;
  value: string;
  /** worktree / path のときだけ。パスの実体 */
  exists?: "dir" | "file" | "missing";
}

export interface PropRowDto {
  label: string;
  group?: string;
  props: PropDto[];
}

/** 拡張 → webview に渡すスレッド（表示に要るものだけ。パスの実体は渡さない） */
export interface ThreadDto {
  key: string;
  id: string;
  title?: string;
  archived: boolean;
  format: ThreadFormat;
  rows: PropRowDto[];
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
  | { type: "openProp"; thread: string; line: number; kind: PropKind; value: string; how: OpenHow }
  | { type: "openThreadDir"; thread: string; how: "explorer" | "window" }
  | { type: "copyId"; thread: string }
  | { type: "openFile"; thread: string; file: ThreadFileKind | SearchFileKind; line?: number };

/**
 * 画面から指された prop を探す。行番号に加えて kind と value も照らし合わせ、
 * 表示した後にファイルが書き換わっていたら見つからない扱いにする（別の prop を開かないため）
 */
export function findProp(t: Thread, line: number, kind: PropKind, value: string): Prop | undefined {
  return t.props.find((p) => p.line === line && p.kind === kind && p.value === value);
}

function propDto(p: Prop): PropDto {
  const dto: PropDto = { line: p.line, kind: p.kind, value: p.value };
  if (p.name !== undefined) {
    dto.name = p.name;
  }
  if (p.resolvedPath !== undefined) {
    dto.exists = p.exists ?? "missing";
  }
  return dto;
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
    rows: groupProps(t.props).map((r) => ({ label: r.label, group: r.group, props: r.props.map(propDto) })),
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
