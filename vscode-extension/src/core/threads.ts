import * as fs from "node:fs/promises";
import * as path from "node:path";
import { META_KEYS, MIGRATION_DOC, parseProp, type StatFn } from "./props";
import { ARCHIVE_THREADS_DIR, THREADS_DIR } from "./locator";
import { collectValues, normalize } from "./text";
import type { SearchFileKind, TaskSummary, Thread, ThreadFiles } from "./types";

/** 検索用に持っておく1行 */
export interface SearchLine {
  file: SearchFileKind;
  /** 1 始まり */
  line: number;
  /** 表示用（jsonl は値だけを「 / 」で繋いだもの） */
  text: string;
  /** 照合用（text を正規化したもの） */
  norm: string;
}

export interface LoadedThread {
  thread: Thread;
  lines: SearchLine[];
}

const OPEN_REVIEW = new Set(["open", "doing", "hold"]);

export const defaultStat: StatFn = async (p) => {
  try {
    const s = await fs.stat(p);
    return s.isDirectory() ? "dir" : s.isFile() ? "file" : undefined;
  } catch {
    return undefined;
  }
};

async function readText(p: string | undefined): Promise<string | undefined> {
  if (!p) {
    return undefined;
  }
  try {
    return await fs.readFile(p, "utf8");
  } catch {
    return undefined;
  }
}

function splitLines(text: string): string[] {
  return text.replace(/^\uFEFF/, "").split(/\r?\n/);
}

interface ParsedLine {
  line: number;
  raw: string;
  value?: Record<string, unknown>;
}

function parseJsonl(text: string): ParsedLine[] {
  const out: ParsedLine[] = [];
  splitLines(text).forEach((raw, i) => {
    if (!raw.trim()) {
      return;
    }
    let value: Record<string, unknown> | undefined;
    try {
      const v: unknown = JSON.parse(raw);
      if (v && typeof v === "object" && !Array.isArray(v)) {
        value = v as Record<string, unknown>;
      }
    } catch {
      value = undefined;
    }
    out.push({ line: i + 1, raw, value });
  });
  return out;
}

/** prop の行の type・kind は全行に共通する語なので、検索に入れない */
function searchableValue(file: SearchFileKind, v: Record<string, unknown>): Record<string, unknown> {
  if (file !== "state" || v.type !== "prop") {
    return v;
  }
  return Object.fromEntries(Object.entries(v).filter(([k]) => k !== "type" && k !== "kind"));
}

function toSearchLines(file: SearchFileKind, text: string | undefined, jsonl: boolean): SearchLine[] {
  if (text === undefined) {
    return [];
  }
  if (!jsonl) {
    return splitLines(text)
      .map((raw, i) => ({ file, line: i + 1, text: raw.trim(), norm: normalize(raw) }))
      .filter((l) => l.text.length > 0);
  }
  return parseJsonl(text).map((p) => {
    const shown = p.value ? collectValues(searchableValue(file, p.value)).join(" / ") : p.raw;
    return { file, line: p.line, text: shown, norm: normalize(shown) };
  });
}

/**
 * フォルダの作成日時と更新日時。
 * フォルダ自体の mtime は直下の追加・削除でしか変わらないので、直下のファイルの mtime も見る。
 */
async function folderTimes(dir: string): Promise<{ createdAt: number; modifiedAt: number }> {
  try {
    const st = await fs.stat(dir);
    let modifiedAt = st.mtimeMs;
    for (const e of await fs.readdir(dir, { withFileTypes: true })) {
      if (e.isFile()) {
        try {
          modifiedAt = Math.max(modifiedAt, (await fs.stat(path.join(dir, e.name))).mtimeMs);
        } catch {
          // 読めないファイルは無視する
        }
      }
    }
    // birthtime が取れない環境（一部の Linux）では 0 になる
    const createdAt = st.birthtimeMs > 0 ? st.birthtimeMs : st.ctimeMs;
    return { createdAt, modifiedAt };
  } catch {
    return { createdAt: 0, modifiedAt: 0 };
  }
}

async function existing(...candidates: string[]): Promise<string | undefined> {
  for (const c of candidates) {
    if ((await defaultStat(c)) === "file") {
      return c;
    }
  }
  return undefined;
}

/** スレッドのフォルダを1つ読む */
export async function loadThread(
  root: string,
  dir: string,
  archived: boolean,
  stat: StatFn = defaultStat,
): Promise<LoadedThread> {
  const id = path.basename(dir);
  const p = (name: string) => path.join(dir, name);
  const files: ThreadFiles = {
    state: await existing(p(`${id}-STATE.jsonl`), p(`${id}-STATE.md`)),
    log: await existing(p(`${id}-log.jsonl`)),
    review: await existing(p(`${id}-REVIEW.jsonl`), p(`${id}-REVIEW.md`)),
    human: await existing(p(`${id}-HUMAN.md`)),
    reviewPending: await existing(path.join(dir, "work", "review", `${id}-review-pending.md`)),
  };
  const format = !files.state ? "noState" : files.state.endsWith(".jsonl") ? "jsonl" : "legacy";

  const thread: Thread = {
    root,
    id,
    dir,
    archived,
    format,
    props: [],
    tasks: [],
    openReviews: 0,
    files,
    problems: [],
    ...(await folderTimes(dir)),
  };

  const stateText = await readText(files.state);
  if (format === "jsonl" && stateText !== undefined) {
    /** note・task が出てきたか（prop の行はその前にまとめる） */
    let pastProps = false;
    for (const pl of parseJsonl(stateText)) {
      const v = pl.value;
      if (!v) {
        thread.problems.push(`STATE.jsonl ${pl.line} 行目を JSON として読めない`);
        continue;
      }
      if (v.type === "meta") {
        if (typeof v.title === "string") {
          thread.title = v.title;
        }
        const old = Object.keys(v).filter((k) => !META_KEYS.includes(k));
        if (old.length > 0) {
          // v1.2.0 までの書き方。値は表示せず、移行を促す
          thread.problems.push(
            `meta に v1.3.0 で廃止したキー（${old.join("・")}）がある。prop の行に移す（${MIGRATION_DOC}）`,
          );
        }
      } else if (v.type === "prop") {
        if (pastProps) {
          thread.problems.push(`STATE.jsonl ${pl.line} 行目: prop の行は meta の直後にまとめる（note・task より前）`);
        }
        const r = await parseProp(v, pl.line, root, stat);
        if (r.ok) {
          thread.props.push(r.prop);
        } else {
          thread.problems.push(r.problem);
        }
      } else {
        pastProps = true;
        if (typeof v.id === "string" && typeof v.status === "string") {
          const task: TaskSummary = { id: v.id, status: v.status, title: typeof v.title === "string" ? v.title : "" };
          if (typeof v.waitingOn === "string") {
            task.waitingOn = v.waitingOn;
          }
          thread.tasks.push(task);
        }
      }
    }
  } else if (format === "legacy") {
    thread.problems.push("STATE.jsonl が無い（v1.0.0 の Markdown 形式?）");
  } else if (format === "noState") {
    thread.problems.push("STATE が無い");
  }

  const reviewText = await readText(files.review);
  const reviewIsJsonl = !!files.review?.endsWith(".jsonl");
  if (reviewText !== undefined && reviewIsJsonl) {
    for (const pl of parseJsonl(reviewText)) {
      if (pl.value && typeof pl.value.status === "string" && OPEN_REVIEW.has(pl.value.status)) {
        thread.openReviews++;
      }
    }
  }

  const logText = await readText(files.log);
  const lines = [
    ...toSearchLines("state", stateText, format === "jsonl"),
    ...toSearchLines("log", logText, true),
    ...toSearchLines("review", reviewText, reviewIsJsonl),
  ];
  return { thread, lines };
}

async function listDirs(parent: string): Promise<string[]> {
  try {
    const entries = await fs.readdir(parent, { withFileTypes: true });
    return entries
      .filter((e) => e.isDirectory() && !e.name.startsWith("."))
      .map((e) => path.join(parent, e.name))
      .sort((a, b) => path.basename(a).localeCompare(path.basename(b)));
  } catch {
    return [];
  }
}

/** ワークスペースの全スレッド（アーカイブを含む）を読む */
export async function loadThreads(root: string, stat: StatFn = defaultStat): Promise<LoadedThread[]> {
  const active = await listDirs(path.join(root, THREADS_DIR));
  const archived = await listDirs(path.join(root, ARCHIVE_THREADS_DIR));
  return Promise.all([
    ...active.map((d) => loadThread(root, d, false, stat)),
    ...archived.map((d) => loadThread(root, d, true, stat)),
  ]);
}
