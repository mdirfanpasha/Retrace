/**
 * Static Circular Dependency & Architecture Hygiene Checker (`npm run check:arch`)
 * Walks `src/` imports to detect module cycles cleanly without external runtime dependencies.
 */
import fs from "node:fs";
import path from "node:path";

function walkTsFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkTsFiles(full, out);
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      out.push(path.resolve(full));
    }
  }
  return out;
}

function resolveImport(fromFile: string, specifier: string): string | null {
  let base: string;
  if (specifier.startsWith("@/")) {
    base = path.resolve(process.cwd(), "src", specifier.slice(2));
  } else if (specifier.startsWith(".")) {
    base = path.resolve(path.dirname(fromFile), specifier);
  } else {
    return null;
  }

  for (const suffix of ["", ".ts", ".tsx", "/index.ts", "/index.tsx"]) {
    const candidate = `${base}${suffix}`;
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return path.resolve(candidate);
    }
  }
  return null;
}

function main() {
  const files = walkTsFiles(path.resolve(process.cwd(), "src"));
  const adj = new Map<string, string[]>();

  for (const file of files) {
    const content = fs.readFileSync(file, "utf8");
    const deps: string[] = [];
    // Ignore `import type` cycles since TypeScript erases type-only imports at runtime
    for (const line of content.split(/\r?\n/)) {
      if (/^\s*import\s+type\b/.test(line)) continue;
      const match = /from\s+["']([^"']+)["']/.exec(line);
      if (!match?.[1]) continue;
      const resolved = resolveImport(file, match[1]);
      if (resolved) deps.push(resolved);
    }
    adj.set(file, deps);
  }

  const state = new Map<string, 1 | 2>();
  const stack: string[] = [];
  const cycles: string[][] = [];

  function dfs(node: string) {
    state.set(node, 1);
    stack.push(node);
    for (const next of adj.get(node) ?? []) {
      const s = state.get(next);
      if (s === 1) {
        cycles.push(
          stack
            .slice(stack.indexOf(next))
            .concat(next)
            .map((p) => path.relative(process.cwd(), p))
        );
      } else if (!s) {
        dfs(next);
      }
    }
    stack.pop();
    state.set(node, 2);
  }

  for (const file of files) {
    if (!state.get(file)) dfs(file);
  }

  if (cycles.length > 0) {
    console.error(`Circular runtime imports detected (${cycles.length}):`);
    for (const c of cycles) console.error(`  - ${c.join(" -> ")}`);
    process.exit(1);
  }

  console.log(`Architecture check OK: 0 circular runtime imports across ${files.length} files.`);
}

main();
