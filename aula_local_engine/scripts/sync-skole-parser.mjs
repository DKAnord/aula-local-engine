#!/usr/bin/env node
/**
 * Syncs prebuilt ESM `skole-parser` into `./vendor/skole-parser`.
 *
 * Usage:
 *   node scripts/sync-skole-parser.mjs --from-local <path-to-skole-parser>
 *   SKOLE_PARSER_LOCAL_DIR=/path/to/skole-parser node scripts/sync-skole-parser.mjs --from-local
 *   node scripts/sync-skole-parser.mjs --from-release v0.3.3 --sha256 <hex>
 *   node scripts/sync-skole-parser.mjs --from-release v0.3.3 --allow-unverified
 */
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ENGINE_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const VENDOR_DIR = join(ENGINE_DIR, "vendor", "skole-parser");
const DEFAULT_LOCAL_DIR = process.env.SKOLE_PARSER_LOCAL_DIR || "";

function parseArgs(argv) {
  const out = { allowUnverified: false, wantLocal: false };
  for (let i = 2; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--from-local") {
      out.wantLocal = true;
      if (argv[i + 1] && !argv[i + 1].startsWith("--")) {
        out.fromLocal = argv[++i];
      }
    } else if (a === "--from-release" && argv[i + 1]) {
      out.fromRelease = argv[++i];
    } else if (a === "--sha256" && argv[i + 1]) {
      out.sha256 = argv[++i];
    } else if (a === "--allow-unverified") {
      out.allowUnverified = true;
    }
  }
  return out;
}

function buildMinimalVendorPkg(pkgJson) {
  return {
    name: "skole-parser",
    version: pkgJson.version,
    license: pkgJson.license ?? "MIT",
    type: "module",
    sideEffects: false,
    main: "./dist/index.js",
    types: "./dist/index.d.ts",
    exports: {
      ".": {
        types: "./dist/index.d.ts",
        import: "./dist/index.js",
        default: "./dist/index.js",
      },
      "./core": {
        types: "./dist/core.d.ts",
        import: "./dist/core.js",
        default: "./dist/core.js",
      },
      "./aula": {
        types: "./dist/aula.d.ts",
        import: "./dist/aula.js",
        default: "./dist/aula.js",
      },
    },
  };
}

function collectTsFiles(dir, acc = []) {
  for (const name of readdirSync(dir).sort()) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) collectTsFiles(full, acc);
    else if (name.endsWith(".ts") && !name.endsWith(".d.ts")) acc.push(full);
  }
  return acc;
}

async function syncFromLocal(srcPkgDir) {
  if (!srcPkgDir) {
    throw new Error(
      "Missing local skole-parser directory. Pass --from-local <path> or set SKOLE_PARSER_LOCAL_DIR.",
    );
  }
  const absSrc = resolve(srcPkgDir);
  const pkgJson = JSON.parse(readFileSync(join(absSrc, "package.json"), "utf8"));
  const srcDir = join(absSrc, "src");
  if (!existsSync(srcDir)) throw new Error(`Missing src/ in ${absSrc}`);

  const tsEntry = join(
    ENGINE_DIR,
    "node_modules",
    "typescript",
    "lib",
    "typescript.js",
  );
  if (!existsSync(tsEntry)) {
    throw new Error(
      `Missing TypeScript compiler at ${tsEntry}. Run 'npm ci' inside aula_local_engine first.`,
    );
  }
  const tsMod = await import(pathToFileURL(tsEntry).href);
  const ts = tsMod.default ?? tsMod;

  rmSync(VENDOR_DIR, { recursive: true, force: true });
  mkdirSync(join(VENDOR_DIR, "dist"), { recursive: true });

  const entryFiles = collectTsFiles(srcDir);
  const compilerOptions = {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    declaration: true,
    declarationMap: false,
    sourceMap: false,
    rewriteRelativeImportExtensions: true,
    strict: true,
    noUncheckedIndexedAccess: true,
    skipLibCheck: true,
    isolatedModules: true,
    resolveJsonModule: true,
    noEmit: false,
    rootDir: srcDir,
    outDir: join(VENDOR_DIR, "dist"),
    types: [],
  };

  const program = ts.createProgram(entryFiles, compilerOptions);
  const emit = program.emit();
  const diags = ts.getPreEmitDiagnostics(program).concat(emit.diagnostics);
  if (diags.length > 0) {
    const msgs = diags.map((d) =>
      ts.flattenDiagnosticMessageText(d.messageText, "\n"),
    );
    throw new Error(`TypeScript compile failed:\n${msgs.join("\n")}`);
  }

  for (const f of ["LICENSE"]) {
    if (existsSync(join(absSrc, f))) {
      cpSync(join(absSrc, f), join(VENDOR_DIR, f));
    }
  }

  const vendorPkg = buildMinimalVendorPkg(pkgJson);
  writeFileSync(
    join(VENDOR_DIR, "package.json"),
    `${JSON.stringify(vendorPkg, null, 2)}\n`,
    "utf8",
  );
  console.log(`Synced local skole-parser v${pkgJson.version} -> ${VENDOR_DIR}`);
}

async function syncFromRelease(tag, expectedSha256, allowUnverified) {
  if (!expectedSha256 && !allowUnverified) {
    throw new Error(
      "Refusing unverified release download: pass --sha256 <64-hex> (or --allow-unverified for local dev).",
    );
  }
  if (expectedSha256 && !/^[0-9a-f]{64}$/i.test(expectedSha256)) {
    throw new Error(`Invalid --sha256 value: ${expectedSha256}`);
  }
  const version = tag.replace(/^v/, "");
  const tgzName = `skole-parser-${version}.tgz`;
  const url = `https://github.com/taskero-dk/skole-parser/releases/download/${tag}/${tgzName}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  const actualSha = createHash("sha256").update(buf).digest("hex");
  if (expectedSha256 && actualSha !== expectedSha256.toLowerCase()) {
    throw new Error(`SHA-256 mismatch: ${actualSha} != ${expectedSha256}`);
  }
  const tmpTgz = join(ENGINE_DIR, ".tmp-skole-parser.tgz");
  writeFileSync(tmpTgz, buf);
  try {
    rmSync(VENDOR_DIR, { recursive: true, force: true });
    mkdirSync(VENDOR_DIR, { recursive: true });
    execFileSync("tar", [
      "-xzf",
      tmpTgz,
      "--strip-components=1",
      "-C",
      VENDOR_DIR,
    ]);
    // Keep only runtime artifacts + license (never vendor upstream README/docs/bench)
    const KEEP = new Set(["dist", "LICENSE", "package.json"]);
    for (const entry of readdirSync(VENDOR_DIR)) {
      if (!KEEP.has(entry)) {
        rmSync(join(VENDOR_DIR, entry), { recursive: true, force: true });
      }
    }
    // Strip upstream devDependencies/scripts so package-lock.json stays lean
    const upstreamPkg = JSON.parse(
      readFileSync(join(VENDOR_DIR, "package.json"), "utf8"),
    );
    writeFileSync(
      join(VENDOR_DIR, "package.json"),
      `${JSON.stringify(buildMinimalVendorPkg(upstreamPkg), null, 2)}\n`,
      "utf8",
    );
  } finally {
    rmSync(tmpTgz, { force: true });
  }
  console.log(
    `Synced release skole-parser ${tag} (sha256:${actualSha}) -> ${VENDOR_DIR}`,
  );
}

const args = parseArgs(process.argv);
if (args.wantLocal) {
  await syncFromLocal(args.fromLocal || DEFAULT_LOCAL_DIR);
} else if (args.fromRelease) {
  await syncFromRelease(args.fromRelease, args.sha256, args.allowUnverified);
} else if (DEFAULT_LOCAL_DIR) {
  await syncFromLocal(DEFAULT_LOCAL_DIR);
} else {
  console.error(
    "Specify --from-local <path> (or SKOLE_PARSER_LOCAL_DIR) or --from-release <tag> --sha256 <hex>",
  );
  process.exit(1);
}
