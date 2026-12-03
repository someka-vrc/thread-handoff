import { makeSnippet, normalize, splitTerms } from "./text";
import type { LoadedThread } from "./threads";
import type { SearchHit, ThreadSearchResult } from "./types";

export interface SearchOptions {
  /** 1スレッドあたりに返すヒット行の上限 */
  maxHitsPerThread?: number;
}

/**
 * STATE・log・REVIEW の値を対象に、空白区切りの全語を含むスレッドを返す（AND）。
 * 語はスレッド内のどの行に散らばっていてもよい。ヒット行は、どれかの語を含む行。
 * スレッドIDも照合する（フォルダ名でしか分からない旧形式のスレッドのため）。
 * query が空なら全スレッドをヒットなしで返す。
 */
export function searchThreads(
  threads: readonly LoadedThread[],
  query: string,
  options: SearchOptions = {},
): ThreadSearchResult[] {
  const terms = splitTerms(query);
  if (terms.length === 0) {
    return threads.map((t) => ({ thread: t.thread, hits: [] }));
  }
  const max = options.maxHitsPerThread ?? 20;
  const results: ThreadSearchResult[] = [];
  for (const t of threads) {
    const idNorm = normalize(t.thread.id);
    const allFound = terms.every((term) => idNorm.includes(term) || t.lines.some((l) => l.norm.includes(term)));
    if (!allFound) {
      continue;
    }
    const hits: SearchHit[] = [];
    for (const l of t.lines) {
      if (terms.some((term) => l.norm.includes(term))) {
        hits.push({ file: l.file, line: l.line, snippet: makeSnippet(l.text, terms) });
        if (hits.length >= max) {
          break;
        }
      }
    }
    results.push({ thread: t.thread, hits });
  }
  return results;
}
