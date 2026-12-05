import * as path from "node:path";
import * as vscode from "vscode";
import { FILE_LABELS, threadKey } from "../core/protocol";
import { groupProps, isTextKind, kindLabel } from "../core/propView";
import { formatDate } from "../core/sort";
import { URL_KINDS, type Prop, type PropRow, type SearchHit, Thread, ThreadFileKind, ThreadSearchResult } from "../core/types";
import type { ThreadStore } from "./store";

export type Node =
  | { type: "root"; root: string; results: ThreadSearchResult[] }
  | { type: "archive"; root: string; results: ThreadSearchResult[] }
  | { type: "thread"; result: ThreadSearchResult }
  | { type: "id"; thread: Thread }
  | { type: "row"; thread: Thread; row: PropRow }
  | { type: "files"; thread: Thread }
  | { type: "file"; thread: Thread; file: ThreadFileKind }
  | { type: "hit"; thread: Thread; hit: SearchHit };

const ROW_ICONS: Record<Prop["kind"], string> = {
  branch: "git-branch",
  worktree: "folder",
  pr: "git-pull-request",
  ticket: "issues",
  path: "file-symlink-directory",
  url: "link-external",
  text: "symbol-string",
};

/**
 * 行の中の prop を短く表す。branch・text は値。ほかは、行の見出しが group なら name か kind、
 * そうでなければ（見出しが name か kind なので）値を出す（webview と同じ規則）
 */
export function propCaption(p: Prop, grouped: boolean): string {
  if (isTextKind(p.kind)) {
    return p.name && grouped ? `${p.name} ${p.value}` : p.value;
  }
  const label = grouped ? (p.name ?? kindLabel(p.kind)) : p.value;
  return p.resolvedPath !== undefined && !p.exists ? `⚠${label}` : label;
}

/** ツリーの行のインライン操作を出し分けるトークン（package.json の viewItem で照合する） */
export function rowContextValue(row: PropRow): string {
  const tokens = ["propRow"];
  if (row.props.some((p) => URL_KINDS.includes(p.kind))) {
    tokens.push("hasUrl");
  }
  if (row.props.some((p) => p.exists === "dir")) {
    tokens.push("hasDir");
  }
  if (row.props.some((p) => p.exists === "file")) {
    tokens.push("hasFile");
  }
  return tokens.join(" ");
}

export function describeCounts(t: Thread, openReviews = t.openReviews): string {
  const n = (s: string) => t.tasks.filter((x) => x.status === s).length;
  const parts: string[] = [];
  if (n("doing")) {
    parts.push(`doing ${n("doing")}`);
  }
  if (n("next")) {
    parts.push(`next ${n("next")}`);
  }
  const waiting = t.tasks.filter((x) => x.waitingOn).length;
  if (waiting) {
    parts.push(`待ち ${waiting}`);
  }
  if (openReviews) {
    parts.push(`指摘 ${openReviews}`);
  }
  return parts.join(" · ");
}

export class ThreadTreeProvider implements vscode.TreeDataProvider<Node> {
  private readonly emitter = new vscode.EventEmitter<Node | undefined>();
  readonly onDidChangeTreeData = this.emitter.event;
  query = "";

  constructor(private readonly store: ThreadStore) {}

  refresh(): void {
    this.emitter.fire(undefined);
  }

  /** ツリーの上に出すメッセージ（空ならメッセージなし） */
  message(): string {
    switch (this.store.status) {
      case "loading":
        return "読み込み中…";
      case "noFolder":
        return "フォルダが開かれていません。thread-handoff のワークスペース（_ops/threads/ がある所）か、その中のフォルダを開いてください。";
      case "notWorkspace":
        return "ここは thread-handoff ワークスペース内ではありません（親フォルダにも _ops/threads/ が見つかりません）。";
      case "ready": {
        if (this.store.total === 0) {
          return "スレッドがまだありません（_ops/threads/ が空）。";
        }
        if (this.query) {
          const n = this.store.search(this.query).length;
          return n === 0 ? `「${this.query}」に一致するスレッドはありません。` : "";
        }
        return "";
      }
    }
  }

  getChildren(node?: Node): Node[] {
    if (!node) {
      if (this.store.status !== "ready") {
        return [];
      }
      const results = this.store.search(this.query);
      if (this.store.roots.length > 1) {
        return this.store.roots.map((root) => ({
          type: "root" as const,
          root,
          results: results.filter((r) => r.thread.root === root),
        }));
      }
      return this.rootChildren(this.store.roots[0], results);
    }
    switch (node.type) {
      case "root":
        return this.rootChildren(node.root, node.results);
      case "archive":
        return node.results.map((result) => ({ type: "thread" as const, result }));
      case "thread": {
        const t = node.result.thread;
        const children: Node[] = [
          ...node.result.hits.map((hit) => ({ type: "hit" as const, thread: t, hit })),
          { type: "id" as const, thread: t },
          ...groupProps(t.props).map((row) => ({ type: "row" as const, thread: t, row })),
        ];
        children.push({ type: "files", thread: t });
        return children;
      }
      case "files":
        return (Object.keys(FILE_LABELS) as ThreadFileKind[])
          .filter((f) => node.thread.files[f])
          .map((file) => ({ type: "file" as const, thread: node.thread, file }));
      default:
        return [];
    }
  }

  private rootChildren(root: string, results: ThreadSearchResult[]): Node[] {
    const active = results.filter((r) => !r.thread.archived);
    const archived = results.filter((r) => r.thread.archived);
    const nodes: Node[] = active.map((result) => ({ type: "thread" as const, result }));
    if (archived.length > 0) {
      nodes.push({ type: "archive", root, results: archived });
    }
    return nodes;
  }

  getTreeItem(node: Node): vscode.TreeItem {
    const filtered = this.query.length > 0;
    // 絞り込みの有無で id を変え、絞り込み中は展開した状態で出す
    const idSuffix = filtered ? `|q:${this.query}` : "";
    switch (node.type) {
      case "root": {
        const item = new vscode.TreeItem(path.basename(node.root), vscode.TreeItemCollapsibleState.Expanded);
        item.description = node.root;
        item.iconPath = new vscode.ThemeIcon("root-folder");
        item.id = `root|${node.root}`;
        return item;
      }
      case "archive": {
        const item = new vscode.TreeItem(
          `アーカイブ (${node.results.length})`,
          filtered ? vscode.TreeItemCollapsibleState.Expanded : vscode.TreeItemCollapsibleState.Collapsed,
        );
        item.iconPath = new vscode.ThemeIcon("archive");
        item.id = `archive|${node.root}${idSuffix}`;
        return item;
      }
      case "thread":
        return this.threadItem(node.result, filtered, idSuffix);
      case "id": {
        const item = new vscode.TreeItem("id", vscode.TreeItemCollapsibleState.None);
        item.description = node.thread.id;
        item.iconPath = new vscode.ThemeIcon("tag");
        item.tooltip = node.thread.dir;
        item.contextValue = "threadId";
        item.id = `${threadKey(node.thread)}|id`;
        return item;
      }
      case "row":
        return this.rowItem(node.thread, node.row);
      case "files": {
        const item = new vscode.TreeItem("ファイル", vscode.TreeItemCollapsibleState.Collapsed);
        item.iconPath = new vscode.ThemeIcon("files");
        item.id = `${threadKey(node.thread)}|files`;
        item.contextValue = "threadFiles";
        return item;
      }
      case "file": {
        const p = node.thread.files[node.file]!;
        const item = new vscode.TreeItem(FILE_LABELS[node.file], vscode.TreeItemCollapsibleState.None);
        item.description = path.basename(p);
        item.resourceUri = vscode.Uri.file(p);
        item.iconPath = vscode.ThemeIcon.File;
        item.tooltip = p;
        item.contextValue = "threadFile file";
        item.command = { command: "vscode.open", title: "開く", arguments: [vscode.Uri.file(p)] };
        return item;
      }
      case "hit": {
        const label = `${FILE_LABELS[node.hit.file]}:${node.hit.line}`;
        const item = new vscode.TreeItem(label, vscode.TreeItemCollapsibleState.None);
        item.description = node.hit.snippet;
        item.tooltip = node.hit.snippet;
        item.iconPath = new vscode.ThemeIcon("search");
        item.contextValue = "hit";
        const p = node.thread.files[node.hit.file];
        if (p) {
          item.command = {
            command: "threadHandoff.openInEditor",
            title: "開く",
            arguments: [node],
          };
        }
        return item;
      }
    }
  }

  private threadItem(r: ThreadSearchResult, filtered: boolean, idSuffix: string): vscode.TreeItem {
    const t = r.thread;
    const item = new vscode.TreeItem(
      t.title ?? t.id,
      filtered && r.hits.length > 0 ? vscode.TreeItemCollapsibleState.Expanded : vscode.TreeItemCollapsibleState.Collapsed,
    );
    // ID はタイトルと並べると見切れるので、子の先頭（id: …）に出す
    const sortKey = this.store.sort.key;
    const date = sortKey === "created" ? t.createdAt : sortKey === "modified" ? t.modifiedAt : 0;
    item.description = [describeCounts(t), date ? formatDate(date) : undefined].filter(Boolean).join("  ");
    item.iconPath = new vscode.ThemeIcon(
      t.problems.length > 0 ? "warning" : t.archived ? "archive" : "comment-discussion",
    );
    item.id = `${threadKey(t)}${idSuffix}`;
    item.contextValue = "thread";
    const md = new vscode.MarkdownString();
    md.appendMarkdown(`**${escapeMd(t.title ?? t.id)}**  \n`);
    md.appendMarkdown(`id: \`${escapeMd(t.id)}\`${t.archived ? "（アーカイブ）" : ""}  \n`);
    md.appendMarkdown(`作成 ${formatDate(t.createdAt)} ／ 更新 ${formatDate(t.modifiedAt)}  \n`);
    for (const task of t.tasks.filter((x) => x.status === "doing")) {
      md.appendMarkdown(`- doing ${escapeMd(task.id)}: ${escapeMd(task.title)}${task.waitingOn ? `（${escapeMd(task.waitingOn)} 待ち）` : ""}\n`);
    }
    for (const p of t.problems) {
      md.appendMarkdown(`\n⚠ ${escapeMd(p)}`);
    }
    item.tooltip = md;
    return item;
  }

  private rowItem(t: Thread, row: PropRow): vscode.TreeItem {
    const item = new vscode.TreeItem(row.label, vscode.TreeItemCollapsibleState.None);
    item.description = row.props.map((p) => propCaption(p, row.group !== undefined)).join("  ");
    const first = row.props[0];
    const missing = row.props.some((p) => p.resolvedPath !== undefined && !p.exists);
    item.iconPath = new vscode.ThemeIcon(missing ? "warning" : row.group ? "symbol-namespace" : ROW_ICONS[first.kind]);
    const md = new vscode.MarkdownString();
    for (const p of row.props) {
      const where = p.resolvedPath === undefined ? "" : p.exists ? "" : "（見つかりません）";
      md.appendMarkdown(`- ${escapeMd(p.name ?? kindLabel(p.kind))}: ${escapeMd(p.value)}${where}\n`);
    }
    item.tooltip = md;
    item.contextValue = rowContextValue(row);
    item.id = `${threadKey(t)}|row|${row.group ?? `#${first.line}`}`;
    item.command = { command: "threadHandoff.openDefault", title: "開く", arguments: [{ type: "row", thread: t, row }] };
    return item;
  }
}

function escapeMd(s: string): string {
  return s.replace(/[\\`*_{}[\]()#+\-.!|<>]/g, "\\$&");
}
