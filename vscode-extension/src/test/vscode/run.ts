// 拡張機能ホストで統合テストを動かす。
// VSCODE_EXECUTABLE にインストール済みの Code.exe を渡すとそれを使い、無ければ stable をダウンロードする。
import * as path from "node:path";
import { runTests } from "@vscode/test-electron";

async function main(): Promise<void> {
  const ext = path.resolve(__dirname, "..", "..", "..");
  const ws = (name: string) => path.join(ext, "fixtures", "workspaces", ...name.split("/"));
  const runs: { folder: string; expect: string }[] = [
    { folder: ws("sample"), expect: "ready" },
    { folder: ws("sample/repos/app"), expect: "ready" },
    { folder: ws("unrelated"), expect: "notWorkspace" },
  ];
  for (const run of runs) {
    await runTests({
      vscodeExecutablePath: process.env.VSCODE_EXECUTABLE || undefined,
      extensionDevelopmentPath: ext,
      extensionTestsPath: path.join(__dirname, "suite.js"),
      extensionTestsEnv: { TH_EXPECT: run.expect, TH_ROOT: ws("sample") },
      launchArgs: [
        run.folder,
        "--disable-extensions",
        "--skip-welcome",
        "--skip-release-notes",
        `--user-data-dir=${path.join(ext, ".vscode-test", "user-data")}`,
      ],
    });
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
