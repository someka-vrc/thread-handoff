// prop の表示に使う関数。webview（ブラウザ）からも使うので node の API に依存しない
import type { Prop, PropKind, PropRow } from "./types";

/** 表示用の kind の名前 */
export function kindLabel(kind: PropKind): string {
  return kind === "pr" ? "PR" : kind;
}

/** group が同じ prop を1行にまとめる（行の並びは最初に出てきた順） */
export function groupProps(props: readonly Prop[]): PropRow[] {
  const rows: PropRow[] = [];
  const byGroup = new Map<string, PropRow>();
  for (const p of props) {
    if (p.group === undefined) {
      rows.push({ label: p.name ?? kindLabel(p.kind), props: [p] });
      continue;
    }
    let row = byGroup.get(p.group);
    if (!row) {
      row = { label: p.group, group: p.group, props: [] };
      byGroup.set(p.group, row);
      rows.push(row);
    }
    row.props.push(p);
  }
  return rows;
}

/** 行の中で値を文字のまま見せる kind（ブランチ名など）。それ以外はボタンにする */
export function isTextKind(kind: PropKind): boolean {
  return kind === "branch" || kind === "text";
}
