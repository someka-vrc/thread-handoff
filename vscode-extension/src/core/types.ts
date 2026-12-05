/** prop の kind（スキーマの enum と同じ） */
export const PROP_KINDS = ["branch", "worktree", "pr", "ticket", "path", "url", "text"] as const;
export type PropKind = (typeof PROP_KINDS)[number];

/** 値が URL の kind（ブラウザで開く） */
export const URL_KINDS: readonly PropKind[] = ["pr", "ticket", "url"];
/** 値がパスの kind（フォルダ・ファイルとして開く） */
export const PATH_KINDS: readonly PropKind[] = ["worktree", "path"];

/** STATE.jsonl の prop の行1つ（スレッドの紐付け） */
export interface Prop {
  /** STATE.jsonl の行番号（1 始まり）。画面からの操作でどの prop かを指すのに使う */
  line: number;
  group?: string;
  kind: PropKind;
  name?: string;
  value: string;
  /** kind が worktree / path のとき、ワークスペースのルートで解決した絶対パス（OS 区切り） */
  resolvedPath?: string;
  /** kind が worktree / path のとき、パスの実体（見つからなければ undefined） */
  exists?: "dir" | "file";
}

/** 画面の1行。group が同じ prop は1行にまとめ、group の無い prop は1つで1行 */
export interface PropRow {
  /** 行の見出し（group、無ければ name か kind） */
  label: string;
  group?: string;
  props: Prop[];
}

/** スレッドのファイルの種類 */
export type ThreadFileKind = "state" | "log" | "review" | "human" | "reviewPending";

/** 検索対象になるファイルの種類 */
export type SearchFileKind = "state" | "log" | "review";

export interface ThreadFiles {
  /** 存在するファイルだけ入る（絶対パス） */
  state?: string;
  log?: string;
  review?: string;
  human?: string;
  reviewPending?: string;
}

export type ThreadFormat =
  /** STATE.jsonl がある（v1.1.0 以降） */
  | "jsonl"
  /** STATE.jsonl が無く STATE.md がある（v1.0.0 以前） */
  | "legacy"
  /** STATE が無い */
  | "noState";

export interface TaskSummary {
  id: string;
  status: string;
  title: string;
  waitingOn?: string;
}

export interface Thread {
  /** ワークスペースのルートの絶対パス */
  root: string;
  /** フォルダ名（= スレッドID） */
  id: string;
  /** スレッドのフォルダの絶対パス */
  dir: string;
  archived: boolean;
  format: ThreadFormat;
  title?: string;
  /** prop の行（ファイルに書かれた順。読めなかった行は problems に入り、ここには入らない） */
  props: Prop[];
  tasks: TaskSummary[];
  /** status が open / doing / hold の指摘の数 */
  openReviews: number;
  files: ThreadFiles;
  /** 読み込み時の問題（壊れた行など）。表示用 */
  problems: string[];
  /** フォルダの作成日時（ms）。取れない環境では変更日時で代用 */
  createdAt: number;
  /** フォルダと直下のファイル（STATE・log など）の最終更新日時（ms） */
  modifiedAt: number;
}

export interface SearchHit {
  file: SearchFileKind;
  /** 1 始まりの行番号 */
  line: number;
  /** 表示用の抜粋 */
  snippet: string;
}

export interface ThreadSearchResult {
  thread: Thread;
  hits: SearchHit[];
}
