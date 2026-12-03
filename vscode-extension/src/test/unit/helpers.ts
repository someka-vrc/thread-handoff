import * as path from "node:path";

/** リポジトリの fixtures/workspaces/<name>（out/test/unit から辿る） */
export function fixture(...p: string[]): string {
  return path.resolve(__dirname, "..", "..", "..", "fixtures", "workspaces", ...p);
}
