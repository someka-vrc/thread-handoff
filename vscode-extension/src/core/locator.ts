import * as fs from "node:fs/promises";
import * as path from "node:path";

export const THREADS_DIR = path.join("_ops", "threads");
export const ARCHIVE_THREADS_DIR = path.join("_ops", "archive", "threads");

export async function isDirectory(p: string): Promise<boolean> {
  try {
    return (await fs.stat(p)).isDirectory();
  } catch {
    return false;
  }
}

/** dir が thread-handoff のワークスペース（`_ops/threads/` がある）か */
export async function isWorkspaceRoot(dir: string): Promise<boolean> {
  return isDirectory(path.join(dir, THREADS_DIR));
}

/**
 * start から親へ辿って、最初に見つかったワークスペースのルートを返す。
 * `repos/<project>` などの子フォルダで VS Code を開いたときのため。
 */
export async function findWorkspaceRoot(start: string): Promise<string | undefined> {
  let dir = path.resolve(start);
  for (;;) {
    if (await isWorkspaceRoot(dir)) {
      return dir;
    }
    const parent = path.dirname(dir);
    if (parent === dir) {
      return undefined;
    }
    dir = parent;
  }
}

/** 開いているフォルダごとにルートを探し、重複を除いて返す */
export async function findWorkspaceRoots(folders: readonly string[]): Promise<string[]> {
  const roots: string[] = [];
  const seen = new Set<string>();
  for (const folder of folders) {
    const root = await findWorkspaceRoot(folder);
    if (!root) {
      continue;
    }
    const key = process.platform === "win32" ? root.toLowerCase() : root;
    if (!seen.has(key)) {
      seen.add(key);
      roots.push(root);
    }
  }
  return roots;
}
