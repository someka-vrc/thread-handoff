import * as vscode from "vscode";
import type { FILE_LABELS } from "./core/protocol";
import {
  copyText,
  openDirInOs,
  openFileInEditor,
  openFolderInNewWindow,
  openProp,
  revealFileInOs,
} from "./vscode/actions";
import { kindLabel } from "./core/propView";
import { URL_KINDS, type Prop, type PropRow } from "./core/types";
import { ALL_SORTS, SORT_KEY_LABELS, SORT_ORDER_LABELS, sortLabel } from "./core/sort";
import { ThreadStore } from "./vscode/store";
import { ThreadTreeProvider, type Node } from "./vscode/tree";
import { ThreadEditorPanel, ThreadPanelViewProvider } from "./vscode/webviewHost";

type FileKey = keyof typeof FILE_LABELS;

/** 統合テスト用に返す（利用者向けの API ではない） */
export interface TestApi {
  store: ThreadStore;
  tree: ThreadTreeProvider;
  setQuery(q: string): void;
}

export function activate(context: vscode.ExtensionContext): TestApi {
  const store = new ThreadStore(context.globalState);
  const tree = new ThreadTreeProvider(store);
  const treeView = vscode.window.createTreeView("threadHandoff.tree", {
    treeDataProvider: tree,
    showCollapseAll: true,
  });

  const updateTree = () => {
    tree.refresh();
    const msg = tree.message();
    treeView.message = msg || undefined;
    treeView.description = [tree.query ? `絞り込み: ${tree.query}` : undefined, sortLabel(store.sort)]
      .filter(Boolean)
      .join("  ");
    void vscode.commands.executeCommand("setContext", "threadHandoff.filtered", tree.query.length > 0);
  };
  const setQuery = (q: string) => {
    tree.query = q.trim();
    updateTree();
  };

  context.subscriptions.push(
    store,
    treeView,
    store.onDidChange(updateTree),
    vscode.window.registerWebviewViewProvider(
      ThreadPanelViewProvider.viewId,
      new ThreadPanelViewProvider(store, context.extensionUri),
    ),

    vscode.commands.registerCommand("threadHandoff.refresh", () => store.reload(true)),
    vscode.commands.registerCommand("threadHandoff.filter", () => {
      // 入力のたびに絞り込む。Esc で入力前の状態に戻す
      const before = tree.query;
      const box = vscode.window.createInputBox();
      box.title = "スレッドの絞り込み";
      box.prompt = "STATE・log・REVIEW の内容で絞り込む（空白区切りで AND）";
      box.placeholder = "例: ログイン 桁数";
      box.value = before;
      let timer: NodeJS.Timeout | undefined;
      let accepted = false;
      box.onDidChangeValue((v) => {
        if (timer) {
          clearTimeout(timer);
        }
        timer = setTimeout(() => setQuery(v), 150);
      });
      box.onDidAccept(() => {
        accepted = true;
        if (timer) {
          clearTimeout(timer);
        }
        setQuery(box.value);
        box.hide();
      });
      box.onDidHide(() => {
        if (timer) {
          clearTimeout(timer);
        }
        if (!accepted) {
          setQuery(before);
        }
        box.dispose();
      });
      box.show();
    }),
    vscode.commands.registerCommand("threadHandoff.clearFilter", () => setQuery("")),
    vscode.commands.registerCommand("threadHandoff.sort", async () => {
      const items = ALL_SORTS.map((s) => ({
        label: `${SORT_KEY_LABELS[s.key]}（${SORT_ORDER_LABELS[s.order]}）`,
        description: s.key === store.sort.key && s.order === store.sort.order ? "現在" : undefined,
        sort: s,
      }));
      const picked = await vscode.window.showQuickPick(items, {
        title: "スレッドの並び順",
        placeHolder: "更新日はフォルダと直下のファイル（STATE・log など）のうち最も新しい日時",
      });
      if (picked) {
        store.setSort(picked.sort);
      }
    }),
    vscode.commands.registerCommand("threadHandoff.openEditor", () =>
      ThreadEditorPanel.show(store, context.extensionUri),
    ),
    vscode.commands.registerCommand("threadHandoff.showPanel", () =>
      vscode.commands.executeCommand(`${ThreadPanelViewProvider.viewId}.focus`),
    ),

    // ツリーの項目から呼ばれるコマンド
    vscode.commands.registerCommand("threadHandoff.openDefault", async (n: Node) => {
      if (n?.type === "row") {
        const p = await pickProp(n.row, () => true, "開くものを選ぶ");
        return p && openProp(p);
      }
      return undefined;
    }),
    vscode.commands.registerCommand("threadHandoff.openExternalUrl", async (n: Node) => {
      if (n?.type === "row") {
        const p = await pickProp(n.row, (x) => URL_KINDS.includes(x.kind), "ブラウザで開くものを選ぶ");
        return p && openProp(p, "browser");
      }
      return undefined;
    }),
    vscode.commands.registerCommand("threadHandoff.openInExplorer", async (n: Node) => {
      if (n?.type === "thread") {
        return openDirInOs(n.result.thread.dir);
      }
      if (n?.type === "id") {
        return openDirInOs(n.thread.dir);
      }
      if (n?.type === "row") {
        const p = await pickProp(n.row, (x) => !!x.exists, "エクスプローラーで開くものを選ぶ");
        return p && openProp(p, "explorer");
      }
      if (n?.type === "file") {
        return revealFileInOs(n.thread.files[n.file]!);
      }
      return undefined;
    }),
    vscode.commands.registerCommand("threadHandoff.openInNewWindow", async (n: Node) => {
      if (n?.type === "thread") {
        return openFolderInNewWindow(n.result.thread.dir);
      }
      if (n?.type === "id") {
        return openFolderInNewWindow(n.thread.dir);
      }
      if (n?.type === "row") {
        const p = await pickProp(n.row, (x) => x.exists === "dir", "VS Code で開くフォルダを選ぶ");
        return p && openProp(p, "window");
      }
      return undefined;
    }),
    vscode.commands.registerCommand("threadHandoff.openInEditor", async (n: Node) => {
      if (n?.type === "row") {
        const p = await pickProp(n.row, (x) => x.exists === "file", "エディタで開くファイルを選ぶ");
        return p && openProp(p, "editor");
      }
      if (n?.type === "file") {
        return openFileInEditor(n.thread.files[n.file as FileKey]!);
      }
      if (n?.type === "hit") {
        const p = n.thread.files[n.hit.file];
        return p ? openFileInEditor(p, n.hit.line) : undefined;
      }
      return undefined;
    }),
    vscode.commands.registerCommand("threadHandoff.copyValue", async (n: Node) => {
      if (n?.type === "id") {
        return copyText(n.thread.id);
      }
      if (n?.type === "row") {
        const p = await pickProp(n.row, () => true, "コピーする値を選ぶ");
        return p && openProp(p, "copy");
      }
      return undefined;
    }),
  );

  updateTree();
  void store.reload(true);
  return { store, tree, setQuery };
}

/** 行の中で条件に合う prop が1つならそれを、複数なら選んでもらう */
async function pickProp(row: PropRow, filter: (p: Prop) => boolean, title: string): Promise<Prop | undefined> {
  const candidates = row.props.filter(filter);
  if (candidates.length <= 1) {
    return candidates[0];
  }
  const picked = await vscode.window.showQuickPick(
    candidates.map((p) => ({ label: p.name ?? kindLabel(p.kind), description: p.value, prop: p })),
    { title: `${row.label}: ${title}` },
  );
  return picked?.prop;
}

export function deactivate(): void {}
