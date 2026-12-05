import { spawn } from "node:child_process";
import * as vscode from "vscode";
import { FILE_LABELS, type OpenHow } from "../core/protocol";
import { URL_KINDS, type Prop, type SearchFileKind, Thread, ThreadFileKind } from "../core/types";

/**
 * フォルダを OS のファイルマネージャーで「中に入った状態」で開く。
 * revealFileInOS は親フォルダを開いて対象を選択するだけなので、フォルダには使わない。
 */
export function openDirInOs(dir: string): void {
  const cmd = process.platform === "win32" ? "explorer.exe" : process.platform === "darwin" ? "open" : "xdg-open";
  const child = spawn(cmd, [dir], { detached: true, stdio: "ignore" });
  child.on("error", (e) => void vscode.window.showErrorMessage(`フォルダを開けません: ${dir} (${e.message})`));
  child.unref();
}

/** ファイルは親フォルダを開いて選択する */
export async function revealFileInOs(file: string): Promise<void> {
  await vscode.commands.executeCommand("revealFileInOS", vscode.Uri.file(file));
}

export async function openFolderInNewWindow(dir: string): Promise<void> {
  await vscode.commands.executeCommand("vscode.openFolder", vscode.Uri.file(dir), { forceNewWindow: true });
}

export async function openFileInEditor(file: string, line?: number): Promise<void> {
  const options: vscode.TextDocumentShowOptions = { preview: true };
  if (line && line > 0) {
    const pos = new vscode.Position(line - 1, 0);
    options.selection = new vscode.Range(pos, pos);
  }
  await vscode.window.showTextDocument(vscode.Uri.file(file), options);
}

export async function openUrl(url: string): Promise<void> {
  const ok = await vscode.env.openExternal(vscode.Uri.parse(url, true));
  if (!ok) {
    void vscode.window.showWarningMessage(`開けませんでした: ${url}`);
  }
}

export async function copyText(text: string): Promise<void> {
  await vscode.env.clipboard.writeText(text);
  vscode.window.setStatusBarMessage(`コピーしました: ${text}`, 2000);
}

/**
 * prop を開く。how を省くと kind ごとの既定
 * （pr・ticket・url はブラウザ、フォルダはエクスプローラー、ファイルはエディタ、branch・text はコピー）
 */
export async function openProp(prop: Prop, how?: OpenHow): Promise<void> {
  if (how === "copy") {
    return copyText(prop.value);
  }
  if (URL_KINDS.includes(prop.kind)) {
    return openUrl(prop.value);
  }
  const target = prop.resolvedPath;
  if (target === undefined) {
    return copyText(prop.value);
  }
  switch (prop.exists) {
    case "dir":
      return how === "window" ? openFolderInNewWindow(target) : openDirInOs(target);
    case "file":
      return how === "explorer" ? revealFileInOs(target) : openFileInEditor(target);
    default:
      void vscode.window.showWarningMessage(`パスが見つかりません: ${target}`);
  }
}

export function threadFilePath(thread: Thread, file: ThreadFileKind | SearchFileKind): string | undefined {
  return thread.files[file];
}

export async function openThreadFile(thread: Thread, file: ThreadFileKind, line?: number): Promise<void> {
  const p = threadFilePath(thread, file);
  if (!p) {
    void vscode.window.showWarningMessage(`${thread.id} に ${FILE_LABELS[file]} がありません`);
    return;
  }
  await openFileInEditor(p, line);
}
