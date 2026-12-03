import * as vscode from "vscode";
import { findWorkspaceRoots } from "../core/locator";
import { threadKey } from "../core/protocol";
import { searchThreads } from "../core/search";
import { DEFAULT_SORT, isSortSpec, sortByThread, type SortSpec } from "../core/sort";
import { loadThreads, type LoadedThread } from "../core/threads";
import type { Thread, ThreadSearchResult } from "../core/types";

const SORT_STATE_KEY = "threadHandoff.sort";

export type StoreStatus = "loading" | "noFolder" | "notWorkspace" | "ready";

/**
 * 検出したワークスペースのスレッドを読み込んで持つ。
 * ファイルの変更を監視して読み直し、変わったら onDidChange を出す。
 */
export class ThreadStore implements vscode.Disposable {
  private readonly emitter = new vscode.EventEmitter<void>();
  readonly onDidChange = this.emitter.event;

  status: StoreStatus = "loading";
  roots: string[] = [];
  private threads: LoadedThread[] = [];
  private byKey = new Map<string, Thread>();
  private watchers: vscode.Disposable[] = [];
  private readonly disposables: vscode.Disposable[] = [];
  private reloadTimer: NodeJS.Timeout | undefined;
  private generation = 0;
  /** 並び順。全ビューで共通にし、次回の起動にも引き継ぐ */
  sort: SortSpec;

  constructor(private readonly memento?: vscode.Memento) {
    const saved = memento?.get<unknown>(SORT_STATE_KEY);
    this.sort = isSortSpec(saved) ? saved : DEFAULT_SORT;
    this.disposables.push(
      this.emitter,
      vscode.workspace.onDidChangeWorkspaceFolders(() => void this.reload(true)),
    );
  }

  /** ルートを探し直してから読む（rediscover）か、今のルートのまま読み直す */
  async reload(rediscover = false): Promise<void> {
    const gen = ++this.generation;
    if (rediscover || this.status === "loading") {
      const folders = (vscode.workspace.workspaceFolders ?? [])
        .filter((f) => f.uri.scheme === "file")
        .map((f) => f.uri.fsPath);
      const roots = await findWorkspaceRoots(folders);
      if (gen !== this.generation) {
        return;
      }
      this.roots = roots;
      this.watch(roots);
      if (folders.length === 0) {
        this.status = "noFolder";
      } else if (roots.length === 0) {
        this.status = "notWorkspace";
      }
    }
    if (this.roots.length === 0) {
      this.threads = [];
      this.byKey.clear();
      this.emitter.fire();
      return;
    }
    const loaded = (await Promise.all(this.roots.map((r) => loadThreads(r)))).flat();
    if (gen !== this.generation) {
      return;
    }
    this.threads = loaded;
    this.byKey = new Map(loaded.map((l) => [threadKey(l.thread), l.thread]));
    this.status = "ready";
    this.emitter.fire();
  }

  /** 連続した変更をまとめて読み直す */
  scheduleReload(): void {
    if (this.reloadTimer) {
      clearTimeout(this.reloadTimer);
    }
    this.reloadTimer = setTimeout(() => void this.reload(), 300);
  }

  private watch(roots: string[]): void {
    this.watchers.forEach((w) => w.dispose());
    this.watchers = roots.map((root) => {
      // ルートが開いたフォルダの外（親）でも RelativePattern なら監視できる
      const w = vscode.workspace.createFileSystemWatcher(
        new vscode.RelativePattern(vscode.Uri.file(root), "_ops/{threads,archive/threads}/**"),
      );
      w.onDidCreate(() => this.scheduleReload());
      w.onDidChange(() => this.scheduleReload());
      w.onDidDelete(() => this.scheduleReload());
      return w;
    });
  }

  /** 絞り込んで、今の並び順で返す */
  search(query: string): ThreadSearchResult[] {
    return sortByThread(searchThreads(this.threads, query), this.sort);
  }

  setSort(sort: SortSpec): void {
    this.sort = sort;
    void this.memento?.update(SORT_STATE_KEY, sort);
    this.emitter.fire();
  }

  get total(): number {
    return this.threads.length;
  }

  get(key: string): Thread | undefined {
    return this.byKey.get(key);
  }

  dispose(): void {
    if (this.reloadTimer) {
      clearTimeout(this.reloadTimer);
    }
    this.watchers.forEach((w) => w.dispose());
    this.disposables.forEach((d) => d.dispose());
  }
}
