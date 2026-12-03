/** 検索用の正規化（全角・半角の揺れと大文字・小文字を吸収する） */
export function normalize(s: string): string {
  return s.normalize("NFKC").toLowerCase();
}

/** 空白区切りの検索語に分ける（全角空白も区切りにする） */
export function splitTerms(query: string): string[] {
  return normalize(query)
    .split(/\s+/)
    .filter((t) => t.length > 0);
}

/** JSON の値に含まれる文字列・数値を、出てきた順に集める（キーは含めない） */
export function collectValues(value: unknown, out: string[] = []): string[] {
  if (typeof value === "string") {
    out.push(value);
  } else if (typeof value === "number" || typeof value === "boolean") {
    out.push(String(value));
  } else if (Array.isArray(value)) {
    for (const v of value) {
      collectValues(v, out);
    }
  } else if (value && typeof value === "object") {
    for (const v of Object.values(value)) {
      collectValues(v, out);
    }
  }
  return out;
}

/** 最初の一致箇所の前後を切り出す */
export function makeSnippet(text: string, terms: readonly string[], width = 80): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= width) {
    return flat;
  }
  const norm = normalize(flat);
  let at = -1;
  for (const t of terms) {
    const i = norm.indexOf(t);
    if (i >= 0 && (at < 0 || i < at)) {
      at = i;
    }
  }
  // NFKC で長さが変わる文字があると位置が少しずれるが、抜粋なので許容する
  const start = Math.max(0, Math.min(at < 0 ? 0 : at - Math.floor(width / 3), flat.length - width));
  const end = Math.min(flat.length, start + width);
  return (start > 0 ? "…" : "") + flat.slice(start, end) + (end < flat.length ? "…" : "");
}
