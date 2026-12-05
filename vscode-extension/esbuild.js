// 拡張本体（Node）と webview（ブラウザ）の2つをバンドルする
const fs = require("node:fs");
const path = require("node:path");
const esbuild = require("esbuild");

const production = process.argv.includes("--production");
const watch = process.argv.includes("--watch");

/** @type {import('esbuild').Plugin} */
const problemMatcher = {
  name: "esbuild-problem-matcher",
  setup(build) {
    build.onStart(() => console.log("[watch] build started"));
    build.onEnd((result) => {
      for (const { text, location } of result.errors) {
        console.error(`✘ [ERROR] ${text}`);
        if (location) {
          console.error(`    ${location.file}:${location.line}:${location.column}:`);
        }
      }
      console.log("[watch] build finished");
    });
  },
};

const common = {
  bundle: true,
  minify: production,
  sourcemap: !production,
  sourcesContent: false,
  logLevel: "silent",
  plugins: [problemMatcher],
};

/** webview のアイコン用に codicons の CSS とフォントを dist/codicons/ にコピーする（vsix は node_modules を含めないため） */
function copyCodicons() {
  const from = path.join(__dirname, "node_modules", "@vscode", "codicons", "dist");
  const to = path.join(__dirname, "dist", "codicons");
  fs.mkdirSync(to, { recursive: true });
  for (const f of ["codicon.css", "codicon.ttf"]) {
    fs.copyFileSync(path.join(from, f), path.join(to, f));
  }
}

async function main() {
  copyCodicons();
  const contexts = await Promise.all([
    esbuild.context({
      ...common,
      entryPoints: ["src/extension.ts"],
      format: "cjs",
      platform: "node",
      target: "node20",
      outfile: "dist/extension.js",
      external: ["vscode"],
    }),
    esbuild.context({
      ...common,
      entryPoints: ["src/webview/main.ts"],
      format: "iife",
      platform: "browser",
      target: "es2022",
      outfile: "dist/webview.js",
    }),
  ]);
  if (watch) {
    await Promise.all(contexts.map((c) => c.watch()));
  } else {
    await Promise.all(contexts.map((c) => c.rebuild()));
    await Promise.all(contexts.map((c) => c.dispose()));
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
