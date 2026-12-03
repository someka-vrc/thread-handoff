import * as path from "node:path";
import type { MetaEntry, MetaValueKind } from "./types";

/** パスの存在を調べる関数（テストで差し替える） */
export type StatFn = (absPath: string) => Promise<"dir" | "file" | undefined>;

const URL_RE = /^[a-z][a-z0-9+.-]*:\/\//i;
const ABS_RE = /^(?:[a-z]:[\\/]|[\\/])/i;
/** キー名からパスだと分かるもの（値が見つからなくても「パスが無い」と表示する） */
const PATH_KEY_RE = /(?:worktree|path|dir|folder|file|repo)s?$/i;

export function isUrl(value: string): boolean {
  return URL_RE.test(value);
}

/**
 * meta の値の種類を決める。
 * - URL（`https://…` など）なら url
 * - パスらしい値（区切りを含む・絶対パス・キー名がパスを示す）は、ワークスペースのルートで解決して存在を調べる
 * - それ以外（ブランチ名・チケット番号など）は text
 */
export async function classifyMetaValue(
  key: string,
  value: string,
  root: string,
  stat: StatFn,
): Promise<MetaEntry> {
  if (isUrl(value)) {
    return { key, value, kind: "url" };
  }
  const trimmed = value.trim();
  const isAbs = ABS_RE.test(trimmed);
  const looksLikePath = isAbs || /[\\/]/.test(trimmed) || trimmed.startsWith(".");
  const pathKey = PATH_KEY_RE.test(key);
  if (!trimmed || /[\r\n]/.test(trimmed) || (!looksLikePath && !pathKey)) {
    return { key, value, kind: "text" };
  }
  const resolvedPath = path.resolve(root, trimmed);
  const found = await stat(resolvedPath);
  let kind: MetaValueKind;
  if (found) {
    kind = found;
  } else if (isAbs || pathKey) {
    kind = "missingPath";
  } else {
    // feat/login のようなブランチ名はパスとして扱わない
    return { key, value, kind: "text" };
  }
  return { key, value, kind, resolvedPath };
}
