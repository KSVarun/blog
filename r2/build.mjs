import { build } from "esbuild";
import { mkdir, copyFile } from "node:fs/promises";
await mkdir("dist/web", { recursive: true });
await build({
  entryPoints: ["src/app.jsx", "src/hash.js", "src/stream.js"],
  bundle: true,
  minify: true,
  format: "esm",
  target: "es2022",
  outdir: "dist/web",
  define: { "process.env.NODE_ENV": '"production"' },
});
for (const file of ["index.html", "icon.svg", "manifest.webmanifest"])
  await copyFile("src/" + file, "dist/web/" + file);
