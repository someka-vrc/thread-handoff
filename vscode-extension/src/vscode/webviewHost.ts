import * as crypto from "node:crypto";
import * as vscode from "vscode";
import { findProp, toDto, type FromWebview, type RootDto, type ToWebview, type ViewState } from "../core/protocol";
import type { ThreadFileKind } from "../core/types";
import { copyText, openDirInOs, openFolderInNewWindow, openProp, openThreadFile } from "./actions";
import type { ThreadStore } from "./store";

type Layout = "panel" | "editor";

/**
 * 下部パネル（WebviewView）とエディタ（WebviewPanel）で共通の webview。
 * 検索語は webview ごとに持つ。
 */
export class ThreadWebview implements vscode.Disposable {
  private query = "";
  private readonly disposables: vscode.Disposable[] = [];

  constructor(
    private readonly webview: vscode.Webview,
    private readonly layout: Layout,
    private readonly store: ThreadStore,
    private readonly extensionUri: vscode.Uri,
  ) {
    const dist = vscode.Uri.joinPath(extensionUri, "dist");
    const media = vscode.Uri.joinPath(extensionUri, "media");
    webview.options = { enableScripts: true, localResourceRoots: [dist, media] };
    webview.html = this.html();
    this.disposables.push(
      webview.onDidReceiveMessage((m: FromWebview) => void this.onMessage(m)),
      store.onDidChange(() => this.post()),
    );
  }

  private state(): ViewState {
    switch (this.store.status) {
      case "loading":
        return { kind: "loading" };
      case "noFolder":
        return { kind: "noFolder" };
      case "notWorkspace":
        return { kind: "notWorkspace" };
      case "ready": {
        const results = this.store.search(this.query);
        const roots: RootDto[] = this.store.roots.map((root) => ({
          root,
          threads: results.filter((r) => r.thread.root === root).map(toDto),
        }));
        return {
          kind: "ready",
          roots,
          query: this.query,
          total: this.store.total,
          matched: results.length,
          sort: this.store.sort,
        };
      }
    }
  }

  post(): void {
    const msg: ToWebview = { type: "state", state: this.state(), layout: this.layout };
    void this.webview.postMessage(msg);
  }

  private async onMessage(m: FromWebview): Promise<void> {
    switch (m.type) {
      case "ready":
        // webview が作り直されたとき（隠して戻したなど）は、webview 側に残した検索語を引き継ぐ
        this.query = m.query;
        this.post();
        return;
      case "search":
        this.query = m.query;
        this.post();
        return;
      case "refresh":
        await this.store.reload(true);
        return;
      case "openProp": {
        const t = this.store.get(m.thread);
        const prop = t && findProp(t, m.line, m.kind, m.value);
        if (prop) {
          await openProp(prop, m.how);
        } else {
          // 表示の後に STATE.jsonl が書き換わった
          void vscode.window.showWarningMessage("STATE.jsonl が変わっていたので、読み込み直しました。もう一度選んでください。");
          await this.store.reload(true);
        }
        return;
      }
      case "copyId": {
        const t = this.store.get(m.thread);
        if (t) {
          await copyText(t.id);
        }
        return;
      }
      case "sort":
        this.store.setSort(m.sort);
        return;
      case "openThreadDir": {
        const t = this.store.get(m.thread);
        if (t) {
          if (m.how === "window") {
            await openFolderInNewWindow(t.dir);
          } else {
            openDirInOs(t.dir);
          }
        }
        return;
      }
      case "openFile": {
        const t = this.store.get(m.thread);
        if (t) {
          await openThreadFile(t, m.file as ThreadFileKind, m.line);
        }
        return;
      }
    }
  }

  private html(): string {
    const nonce = crypto.randomBytes(16).toString("base64");
    const w = this.webview;
    const script = w.asWebviewUri(vscode.Uri.joinPath(this.extensionUri, "dist", "webview.js"));
    const style = w.asWebviewUri(vscode.Uri.joinPath(this.extensionUri, "media", "webview.css"));
    // codicons はビルド時に dist/codicons/ へコピーしたもの（node_modules は vsix に入れない）
    const codicons = w.asWebviewUri(vscode.Uri.joinPath(this.extensionUri, "dist", "codicons", "codicon.css"));
    return `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${w.cspSource}; font-src ${w.cspSource}; script-src 'nonce-${nonce}';">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<link rel="stylesheet" href="${codicons}">
<link rel="stylesheet" href="${style}">
<title>Thread Handoff</title>
</head>
<body class="layout-${this.layout}">
<div id="app"></div>
<script nonce="${nonce}" src="${script}"></script>
</body>
</html>`;
  }

  dispose(): void {
    this.disposables.forEach((d) => d.dispose());
  }
}

/** 下部パネルの WebviewView */
export class ThreadPanelViewProvider implements vscode.WebviewViewProvider {
  static readonly viewId = "threadHandoff.panelView";

  constructor(
    private readonly store: ThreadStore,
    private readonly extensionUri: vscode.Uri,
  ) {}

  resolveWebviewView(view: vscode.WebviewView): void {
    const host = new ThreadWebview(view.webview, "panel", this.store, this.extensionUri);
    view.onDidDispose(() => host.dispose());
  }
}

/** エディタ領域の WebviewPanel（1つだけ開く） */
export class ThreadEditorPanel {
  private static current: vscode.WebviewPanel | undefined;

  static show(store: ThreadStore, extensionUri: vscode.Uri): void {
    if (ThreadEditorPanel.current) {
      ThreadEditorPanel.current.reveal();
      return;
    }
    const panel = vscode.window.createWebviewPanel(
      "threadHandoff.editor",
      "Thread Handoff",
      vscode.ViewColumn.Active,
      { retainContextWhenHidden: false },
    );
    panel.iconPath = new vscode.ThemeIcon("comment-discussion");
    const host = new ThreadWebview(panel.webview, "editor", store, extensionUri);
    ThreadEditorPanel.current = panel;
    panel.onDidDispose(() => {
      host.dispose();
      ThreadEditorPanel.current = undefined;
    });
  }
}
