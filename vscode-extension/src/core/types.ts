/** STATE.jsonl の meta の値をどう扱うか */
export type MetaValueKind = "url" | "dir" | "file" | "missingPath" | "text";

export interface MetaEntry {
  key: string;
  value: string;
  kind: MetaValueKind;
  /** kind が dir / file / missingPath のとき、ワークスペースのルートで解決した絶対パス（OS 区切り） */
  resolvedPath?: string;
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
  /** type / thread / title を除いた meta の属性（ファイルに書かれた順） */
  meta: MetaEntry[];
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
