import * as path from "node:path";
import { PATH_KINDS, PROP_KINDS, URL_KINDS, type Prop, type PropKind } from "./types";

/** パスの存在を調べる関数（テストで差し替える） */
export type StatFn = (absPath: string) => Promise<"dir" | "file" | undefined>;

/** check.py の MIGRATION_HINT と同じ移行ガイドを指す */
export const MIGRATION_DOC = "docs/migration/v1.2.0-to-v1.3.0.md";

/** meta に置いてよいキー */
export const META_KEYS: readonly string[] = ["type", "thread", "title"];

const URL_RE = /^[a-z][a-z0-9+.-]*:\/\//i;
const PROP_KEYS = new Set(["type", "group", "kind", "name", "value"]);

export function isUrl(value: string): boolean {
  return URL_RE.test(value);
}

export function isPropKind(v: unknown): v is PropKind {
  return typeof v === "string" && (PROP_KINDS as readonly string[]).includes(v);
}

export type PropParseResult = { ok: true; prop: Prop } | { ok: false; problem: string };

/**
 * prop の行を読む。値の型は kind だけで決める（値の見た目から推測しない）。
 * worktree / path はワークスペースのルートで解決して、存在を調べる。
 */
export async function parseProp(
  v: Record<string, unknown>,
  line: number,
  root: string,
  stat: StatFn,
): Promise<PropParseResult> {
  const where = `STATE.jsonl ${line} 行目の prop`;
  const extra = Object.keys(v).filter((k) => !PROP_KEYS.has(k));
  if (extra.length > 0) {
    return { ok: false, problem: `${where}に知らないキー（${extra.join("・")}）がある` };
  }
  if (!isPropKind(v.kind)) {
    return { ok: false, problem: `${where}の kind が無いか、知らない値（${String(v.kind ?? "なし")}）` };
  }
  const kind = v.kind;
  if (typeof v.value !== "string" || !v.value.trim()) {
    return { ok: false, problem: `${where}に value が無い` };
  }
  const value = v.value;
  if (URL_KINDS.includes(kind) && !isUrl(value)) {
    return { ok: false, problem: `${where}（${kind}）の value が URL でない` };
  }
  if (PATH_KINDS.includes(kind) && isUrl(value)) {
    return { ok: false, problem: `${where}（${kind}）の value がパスでなく URL` };
  }
  const prop: Prop = { line, kind, value };
  if (typeof v.group === "string" && v.group) {
    prop.group = v.group;
  }
  if (typeof v.name === "string" && v.name) {
    prop.name = v.name;
  }
  if (PATH_KINDS.includes(kind)) {
    prop.resolvedPath = path.resolve(root, value.trim());
    prop.exists = await stat(prop.resolvedPath);
  }
  return { ok: true, prop };
}
