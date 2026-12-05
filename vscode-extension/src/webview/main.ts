// webview（ブラウザ側）。表示する値は AI が書いた自由文なので、innerHTML は使わず textContent で入れる。
import type { FromWebview, OpenHow, PropDto, PropRowDto, RootDto, ThreadDto, ToWebview, ViewState } from "../core/protocol";
import { isTextKind, kindLabel } from "../core/propView";
import { URL_KINDS, type PropKind } from "../core/types";
import { FILE_LABELS } from "../core/protocol";
import { ALL_SORTS, formatDate, SORT_KEY_LABELS, SORT_ORDER_LABELS, type SortSpec } from "../core/sort";

interface VsCodeApi {
  postMessage(msg: FromWebview): void;
  getState(): { query?: string; archiveOpen?: boolean } | undefined;
  setState(s: { query?: string; archiveOpen?: boolean }): void;
}
declare function acquireVsCodeApi(): VsCodeApi;

(() => {
  const vscode = acquireVsCodeApi();
  const saved = vscode.getState() ?? {};
  let query = saved.query ?? "";
  let archiveOpen = saved.archiveOpen ?? false;
  const send = (m: FromWebview) => vscode.postMessage(m);
  const save = () => vscode.setState({ query, archiveOpen });

  type Child = Node | string | null | undefined | false;
  function h<K extends keyof HTMLElementTagNameMap>(
    tag: K,
    props: { class?: string; title?: string; onclick?: (e: Event) => void } = {},
    ...children: Child[]
  ): HTMLElementTagNameMap[K] {
    const el = document.createElement(tag);
    if (props.class) {
      el.className = props.class;
    }
    if (props.title) {
      el.title = props.title;
    }
    if (props.onclick) {
      el.addEventListener("click", props.onclick);
    }
    for (const c of children) {
      if (c === null || c === undefined || c === false) {
        continue;
      }
      el.append(typeof c === "string" ? document.createTextNode(c) : c);
    }
    return el;
  }

  function button(label: string, title: string, onclick: () => void, cls = "btn"): HTMLButtonElement {
    const b = h("button", { class: cls, title, onclick: (e) => (e.stopPropagation(), onclick()) }, label);
    b.type = "button";
    return b;
  }

  /** 常に見えるアイコンのボタン（codicons） */
  function iconButton(icon: string, title: string, onclick: () => void, cls = ""): HTMLButtonElement {
    const b = h(
      "button",
      { class: `icon-btn${cls ? ` ${cls}` : ""}`, title, onclick: (e) => (e.stopPropagation(), onclick()) },
      h("i", { class: `codicon codicon-${icon}` }),
    );
    b.type = "button";
    b.setAttribute("aria-label", title);
    return b;
  }

  /** 検索語を <mark> で強調する（大文字・小文字を区別しない） */
  function highlight(text: string): Node {
    const terms = query
      .normalize("NFKC")
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);
    const frag = document.createDocumentFragment();
    if (terms.length === 0) {
      frag.append(text);
      return frag;
    }
    const lower = text.toLowerCase();
    let i = 0;
    while (i < text.length) {
      let best = -1;
      let len = 0;
      for (const t of terms) {
        const at = lower.indexOf(t, i);
        if (at >= 0 && (best < 0 || at < best)) {
          best = at;
          len = t.length;
        }
      }
      if (best < 0) {
        frag.append(text.slice(i));
        break;
      }
      frag.append(text.slice(i, best), h("mark", {}, text.slice(best, best + len)));
      i = best + len;
    }
    return frag;
  }

  // ---- 骨組み ----
  const app = document.getElementById("app")!;
  const input = h("input", { class: "search" });
  input.type = "search";
  input.placeholder = "STATE・log・REVIEW を検索（空白区切りで AND）";
  input.value = query;
  input.setAttribute("aria-label", "スレッドを検索");
  const count = h("span", { class: "count" });
  let sort: SortSpec = { key: "id", order: "asc" };
  const sortSelect = h("select", { class: "sort", title: "並び順（更新日はフォルダと直下のファイルのうち最も新しい日時）" });
  sortSelect.setAttribute("aria-label", "並び順");
  for (const s of ALL_SORTS) {
    const o = h("option", {}, `${SORT_KEY_LABELS[s.key]} ${SORT_ORDER_LABELS[s.order]}`);
    o.value = `${s.key}:${s.order}`;
    sortSelect.append(o);
  }
  sortSelect.addEventListener("change", () => {
    const [key, order] = sortSelect.value.split(":") as [SortSpec["key"], SortSpec["order"]];
    send({ type: "sort", sort: { key, order } });
  });
  let timer: number | undefined;
  input.addEventListener("input", () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      query = input.value;
      save();
      send({ type: "search", query });
    }, 120);
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && input.value) {
      input.value = "";
      query = "";
      save();
      send({ type: "search", query });
    }
  });
  const toolbar = h(
    "div",
    { class: "toolbar" },
    input,
    count,
    sortSelect,
    button("↻", "再読み込み", () => send({ type: "refresh" }), "btn icon"),
  );
  const list = h("div", { class: "list" });
  app.append(toolbar, list);

  // ---- 描画 ----
  const KIND_ICONS: Record<PropKind, string> = {
    branch: "git-branch",
    worktree: "folder",
    pr: "git-pull-request",
    ticket: "issues",
    path: "file-symlink-directory",
    url: "link",
    text: "symbol-string",
  };
  const isUrlKind = (k: PropKind) => URL_KINDS.includes(k);

  /** 文字として見せる値（クリックでコピー） */
  function copyable(text: string, title: string, onCopy: () => void, cls = ""): HTMLElement {
    return h("span", { class: `copyable${cls ? ` ${cls}` : ""}`, title: `${title}（クリックでコピー）`, onclick: onCopy }, highlight(text));
  }

  /** 行の中の prop 1つ。値の型は kind で決まっている（拡張が推測しない） */
  function propItem(t: ThreadDto, row: PropRowDto, p: PropDto): HTMLElement {
    const open = (how: OpenHow) => send({ type: "openProp", thread: t.key, line: p.line, kind: p.kind, value: p.value, how });
    const what = p.name ?? kindLabel(p.kind);
    const icon = h("i", { class: `codicon codicon-${KIND_ICONS[p.kind]} kind-icon`, title: kindLabel(p.kind) });
    if (isTextKind(p.kind)) {
      return h(
        "span",
        { class: "prop" },
        icon,
        p.name && row.group ? h("span", { class: "prop-name" }, p.name) : null,
        copyable(p.value, `${what}: ${p.value}`, () => open("copy"), "prop-value"),
      );
    }
    // 行の見出しが group のときは何の prop かを、そうでなければ値を見せる。
    // 文字はクリックでコピー、開く操作はアイコンのボタンにそろえる
    const caption = (title: string, cls = "prop-value") =>
      copyable(row.group ? what : p.value, `${what}: ${p.value}${title}`, () => open("copy"), cls);
    if (isUrlKind(p.kind)) {
      return h(
        "span",
        { class: "prop" },
        icon,
        caption(""),
        iconButton("link-external", `ブラウザで開く: ${p.value}`, () => open("browser")),
      );
    }
    if (p.exists === "dir") {
      return h(
        "span",
        { class: "prop" },
        icon,
        caption(""),
        iconButton("vscode", `新しい VS Code ウィンドウで開く: ${p.value}`, () => open("window")),
        iconButton("folder-opened", `エクスプローラーで開く: ${p.value}`, () => open("explorer")),
      );
    }
    if (p.exists === "file") {
      return h(
        "span",
        { class: "prop" },
        h("i", { class: "codicon codicon-file kind-icon", title: kindLabel(p.kind) }),
        caption(""),
        iconButton("go-to-file", `エディタで開く: ${p.value}`, () => open("editor")),
        iconButton("folder-opened", `エクスプローラーで場所を開く: ${p.value}`, () => open("explorer")),
      );
    }
    return h(
      "span",
      { class: "prop missing" },
      h("i", { class: "codicon codicon-warning kind-icon", title: "パスが見つかりません" }),
      caption("（パスが見つかりません）"),
    );
  }

  function propRows(t: ThreadDto): HTMLElement {
    const idRow = [
      h("span", { class: "row-label" }, "id"),
      h(
        "span",
        { class: "row-items" },
        h(
          "span",
          { class: "prop" },
          copyable(t.id, `id: ${t.id}`, () => send({ type: "copyId", thread: t.key }), "prop-value thread-id"),
          iconButton("vscode", "スレッドのフォルダを新しい VS Code ウィンドウで開く", () =>
            send({ type: "openThreadDir", thread: t.key, how: "window" }),
          ),
          iconButton("folder-opened", "スレッドのフォルダをエクスプローラーで開く", () =>
            send({ type: "openThreadDir", thread: t.key, how: "explorer" }),
          ),
        ),
      ),
    ];
    const rows = t.rows.flatMap((row) => [
      h("span", { class: "row-label", title: row.group ? `group: ${row.group}` : undefined }, row.label),
      h("span", { class: "row-items" }, ...row.props.map((p) => propItem(t, row, p))),
    ]);
    return h("div", { class: "props" }, ...idRow, ...rows);
  }

  function badges(t: ThreadDto): HTMLElement {
    const b = h("span", { class: "badges" });
    const add = (n: number, label: string, cls: string) => {
      if (n > 0) {
        b.append(h("span", { class: `badge ${cls}` }, `${label} ${n}`));
      }
    };
    add(t.counts.doing, "doing", "doing");
    add(t.counts.next, "next", "next");
    add(t.counts.later, "later", "later");
    add(t.counts.waiting, "待ち", "waiting");
    add(t.openReviews, "指摘", "review");
    if (t.format !== "jsonl") {
      b.append(h("span", { class: "badge warn" }, t.format === "legacy" ? "旧形式" : "STATE なし"));
    }
    return b;
  }

  function threadCard(t: ThreadDto): HTMLElement {
    const head = h(
      "div",
      { class: "thread-head" },
      h("span", { class: "thread-title", title: t.title ?? t.id }, highlight(t.title ?? t.id)),
      badges(t),
      sort.key !== "id"
        ? h(
            "span",
            { class: "thread-date", title: `作成 ${formatDate(t.createdAt)} ／ 更新 ${formatDate(t.modifiedAt)}` },
            `${sort.key === "created" ? "作成" : "更新"} ${formatDate(sort.key === "created" ? t.createdAt : t.modifiedAt)}`,
          )
        : null,
    );
    const files = h(
      "div",
      { class: "files" },
      ...t.files.map((f) => {
        const a = h("a", { class: "file", title: `${FILE_LABELS[f]} を開く`, onclick: () => send({ type: "openFile", thread: t.key, file: f }) }, FILE_LABELS[f]);
        a.href = "#";
        a.addEventListener("click", (e) => e.preventDefault());
        return a;
      }),
    );
    const doing =
      t.doing.length > 0
        ? h(
            "ul",
            { class: "doing" },
            ...t.doing.map((d) =>
              h(
                "li",
                {},
                h("span", { class: "task-id" }, d.id),
                " ",
                highlight(d.title),
                d.waitingOn ? h("span", { class: "badge waiting" }, `${d.waitingOn} 待ち`) : null,
              ),
            ),
          )
        : null;
    const hits =
      t.hits.length > 0
        ? h(
            "ul",
            { class: "hits" },
            ...t.hits.map((hit) =>
              h(
                "li",
                {
                  class: "hit",
                  title: "該当行を開く",
                  onclick: () => send({ type: "openFile", thread: t.key, file: hit.file, line: hit.line }),
                },
                h("span", { class: "hit-loc" }, `${FILE_LABELS[hit.file]}:${hit.line}`),
                h("span", { class: "hit-text" }, highlight(hit.snippet)),
              ),
            ),
          )
        : null;
    const problems =
      t.problems.length > 0 ? h("div", { class: "problems" }, ...t.problems.map((p) => h("div", {}, `⚠ ${p}`))) : null;
    return h(
      "section",
      { class: `thread${t.archived ? " archived" : ""}` },
      head,
      h("div", { class: "thread-body" }, propRows(t), doing, hits, problems, files),
    );
  }

  function renderRoot(r: RootDto, showHeader: boolean): HTMLElement[] {
    const out: HTMLElement[] = [];
    if (showHeader) {
      out.push(h("h2", { class: "root" }, r.root));
    }
    const active = r.threads.filter((t) => !t.archived);
    const archived = r.threads.filter((t) => t.archived);
    out.push(h("div", { class: "threads" }, ...active.map(threadCard)));
    if (archived.length > 0) {
      const det = h("details", { class: "archive" }, h("summary", {}, `アーカイブ (${archived.length})`));
      det.open = archiveOpen || query.trim().length > 0;
      det.addEventListener("toggle", () => {
        if (!query.trim()) {
          archiveOpen = det.open;
          save();
        }
      });
      det.append(h("div", { class: "threads" }, ...archived.map(threadCard)));
      out.push(det);
    }
    return out;
  }

  function render(state: ViewState, layout: string): void {
    document.body.className = `layout-${layout}`;
    list.replaceChildren();
    toolbar.hidden = state.kind !== "ready";
    switch (state.kind) {
      case "loading":
        list.append(h("p", { class: "empty" }, "読み込み中…"));
        return;
      case "noFolder":
        list.append(h("p", { class: "empty" }, "フォルダが開かれていません。thread-handoff のワークスペースか、その中のフォルダを開いてください。"));
        return;
      case "notWorkspace":
        list.append(h("p", { class: "empty" }, "ここは thread-handoff ワークスペース内ではありません（親フォルダにも _ops/threads/ が見つかりません）。"));
        return;
      case "ready": {
        sort = state.sort;
        sortSelect.value = `${sort.key}:${sort.order}`;
        count.textContent = state.query.trim() ? `${state.matched} / ${state.total} スレッド` : `${state.total} スレッド`;
        if (state.total === 0) {
          list.append(h("p", { class: "empty" }, "スレッドがまだありません（_ops/threads/ が空）。"));
          return;
        }
        if (state.matched === 0) {
          list.append(h("p", { class: "empty" }, `「${state.query}」に一致するスレッドはありません。`));
          return;
        }
        const multi = state.roots.length > 1;
        for (const r of state.roots) {
          if (r.threads.length > 0 || multi) {
            list.append(...renderRoot(r, multi));
          }
        }
      }
    }
  }

  window.addEventListener("message", (e: MessageEvent<ToWebview>) => {
    if (e.data?.type === "state") {
      render(e.data.state, e.data.layout);
    }
  });
  send({ type: "ready", query });
})();
