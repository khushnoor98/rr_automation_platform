// Bundles the Hono API (server/index.ts) into the single self-contained file the Databricks App
// runs: server/dist/bundle.mjs. Replaces an inline esbuild CLI call so `npm run build` works the
// same on Windows, macOS and Linux (CI).
import { build } from "esbuild";

await build({
  entryPoints: ["server/index.ts"],
  bundle: true,
  platform: "node",
  format: "esm",
  outfile: "server/dist/bundle.mjs",
  // Some CommonJS dependencies call require() at runtime; give the ESM bundle a require().
  banner: { js: "import { createRequire } from 'module'; const require = createRequire(import.meta.url);" },
});
console.log("built server/dist/bundle.mjs");
