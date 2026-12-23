import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  scan,
  isNextProject,
  detectInstallRoot,
  installRestores,
  dirSize,
  toNextApp,
} from "../src/discover.js";

let root: string;

function write(rel: string, content = "x"): string {
  const full = path.join(root, rel);
  mkdirSync(path.dirname(full), { recursive: true });
  writeFileSync(full, content);
  return full;
}

function rels(paths: string[]): string[] {
  return paths.map((p) => path.relative(root, p)).sort();
}

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), "next-nuke-discover-"));

  // Workspace root (pnpm).
  write("pnpm-lock.yaml", "lockfileVersion: 9");
  write("pnpm-workspace.yaml", "packages:\n  - apps/*");
  write("package.json", JSON.stringify({ name: "root", scripts: { build: "turbo run build" } }));
  write("node_modules/.modules.yaml", "x");
  // Decoy: a .next INSIDE node_modules must never be discovered.
  write("node_modules/some-dep/.next/BUILD_ID", "should-not-be-found");
  write(".turbo/cache/blob", "x");

  // apps/web — real Next app (config + dependency).
  write("apps/web/package.json", JSON.stringify({ name: "web", dependencies: { next: "15.0.0" } }));
  write("apps/web/next.config.js", "module.exports = {}");
  write("apps/web/.next/BUILD_ID", "abc");
  write("apps/web/.next/cache/big", "x".repeat(2000)); // legacy build cache
  write("apps/web/.next/dev/cache/big", "x".repeat(2000)); // Next.js 16 dev cache
  write("apps/web/node_modules/dep/index.js", "x");

  // apps/docs — real Next app (devDependency only).
  write("apps/docs/package.json", JSON.stringify({ name: "docs", devDependencies: { next: "15.0.0" } }));
  write("apps/docs/.next/BUILD_ID", "def");

  // packages/ui — has a .next but is NOT a Next app.
  write("packages/ui/package.json", JSON.stringify({ name: "ui" }));
  write("packages/ui/.next/junk", "x");
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("scan", () => {
  it("finds every .next below the root", () => {
    const { nextDirs } = scan(root);
    expect(rels(nextDirs)).toEqual([
      "apps/docs/.next",
      "apps/web/.next",
      "packages/ui/.next",
    ]);
  });

  it("never descends into node_modules (decoy .next is not found)", () => {
    const { nextDirs } = scan(root);
    expect(nextDirs.some((p) => p.includes("node_modules"))).toBe(false);
  });

  it("finds node_modules dirs but does not descend into them", () => {
    const { nodeModulesDirs } = scan(root);
    expect(rels(nodeModulesDirs)).toEqual([
      "apps/web/node_modules",
      "node_modules",
    ]);
  });

  it("finds .turbo dirs", () => {
    const { turboDirs } = scan(root);
    expect(rels(turboDirs)).toEqual([".turbo"]);
  });
});

describe("isNextProject", () => {
  it("is true for a config or a next dependency", () => {
    expect(isNextProject(path.join(root, "apps/web"))).toBe(true);
    expect(isNextProject(path.join(root, "apps/docs"))).toBe(true);
  });
  it("is false when there is no next signal", () => {
    expect(isNextProject(path.join(root, "packages/ui"))).toBe(false);
  });
});

describe("dirSize", () => {
  it("sums file sizes recursively", () => {
    expect(dirSize(path.join(root, "apps/web/.next"))).toBeGreaterThanOrEqual(2000);
  });
});

describe("toNextApp", () => {
  it("captures a relative label and both cache dirs (build + Next 16 dev)", () => {
    const app = toNextApp(path.join(root, "apps/web/.next"), root);
    expect(app.label).toBe("apps/web");
    expect(app.cacheDirs).toEqual([
      path.join(root, "apps/web/.next/cache"),
      path.join(root, "apps/web/.next/dev/cache"),
    ]);
  });
  it("reports no cache dirs when absent", () => {
    const app = toNextApp(path.join(root, "apps/docs/.next"), root);
    expect(app.cacheDirs).toEqual([]);
  });
});

describe("detectInstallRoot", () => {
  it("finds the pnpm root at the workspace root", () => {
    const res = detectInstallRoot(root);
    expect(res).toEqual({
      ok: true,
      root: { dir: path.resolve(root), pm: "pnpm", aboveScanRoot: false },
    });
  });

  it("walks up from an app to the workspace root", () => {
    const res = detectInstallRoot(path.join(root, "apps/web"));
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.root.pm).toBe("pnpm");
      expect(res.root.dir).toBe(path.resolve(root));
      expect(res.root.aboveScanRoot).toBe(true);
    }
  });

  it("reports ambiguous when multiple lockfiles collide", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "next-nuke-ambi-"));
    writeFileSync(path.join(dir, "pnpm-lock.yaml"), "x");
    writeFileSync(path.join(dir, "package-lock.json"), "{}");
    try {
      const res = detectInstallRoot(dir);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.reason).toBe("ambiguous");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("reports none when no lockfile exists", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "next-nuke-none-"));
    try {
      const res = detectInstallRoot(dir);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.reason).toBe("none");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("installRestores", () => {
  // Each lockfile has the members apps/web and apps/empty, and a package named dev.
  const lockfiles = [
    [
      "package-lock.json",
      "npm",
      '{"packages":{"":{"devDependencies":{"dev":"1.0.0"}},"apps/web":{},"apps/empty":{},"node_modules/dev":{"dev":true}}}',
    ],
    [
      "pnpm-lock.yaml",
      "pnpm",
      "importers:\n\n  .:\n    devDependencies:\n      dev:\n        version: 1.0.0\n\n  apps/empty: {}\n\n  apps/web:\n    dependencies:\n      dev:\n        version: 1.0.0\n\npackages:\n\n  dev@1.0.0:\n    dev: true\n",
    ],
    [
      "bun.lock",
      "bun",
      '{\n  "workspaces": {\n    "": {\n      "devDependencies": {\n        "dev": "1.0.0",\n      },\n    },\n    "apps/empty": {\n      "name": "e",\n    },\n    "apps/web": {\n      "name": "w",\n    },\n  },\n  "packages": {\n    "dev": ["dev@1.0.0", "", {}, "sha512-x"],\n  }\n}\n',
    ],
    [
      "yarn.lock",
      "yarn",
      '"dev@npm:1.0.0":\n  resolution: "dev@npm:1.0.0"\n\n"e@workspace:apps/empty":\n  resolution: "e@workspace:apps/empty"\n\n"w@workspace:apps/web":\n  resolution: "w@workspace:apps/web"\n',
    ],
  ] as const;

  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), "next-nuke-members-"));
    writeFileSync(path.join(dir, "package.json"), '{"workspaces":["apps/*"]}');
    for (const project of ["apps/web", "apps/empty", "dev"]) {
      mkdirSync(path.join(dir, project), { recursive: true });
      writeFileSync(path.join(dir, project, "package.json"), "{}");
    }
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const restores = (pm: "npm" | "pnpm" | "yarn" | "bun", project: string): boolean =>
    installRestores({ dir, pm, aboveScanRoot: false }, path.join(dir, project));

  it.each(lockfiles)("%s: members only", (file, pm, lock) => {
    for (const text of [lock, lock.replaceAll("\n", "\r\n")]) {
      writeFileSync(path.join(dir, file), text);
      expect(["", "apps/web", "apps/empty", "dev"].map((p) => restores(pm, p))).toEqual([
        true,
        true,
        true,
        false,
      ]);
    }
  });

  it("bun.lock: a folder that shares its name with a key is not a member", () => {
    mkdirSync(path.join(dir, "packages"));
    writeFileSync(path.join(dir, "packages/package.json"), "{}");
    for (const [, , lock] of lockfiles.filter(([file]) => file === "bun.lock")) {
      for (const text of [lock, lock.replaceAll("  ", " ")]) {
        writeFileSync(path.join(dir, "bun.lock"), text);
        expect([restores("bun", "packages"), restores("bun", "apps/web")]).toEqual([false, true]);
      }
    }
  });

  it.each([
    ["yarn.lock", "yarn", "# yarn lockfile v1\n"],
    ["bun.lockb", "bun", "binary"],
    ["package-lock.json", "npm", "<<<<<<< HEAD"],
  ] as const)("%s without a readable member list gets the benefit of the doubt", (file, pm, lock) => {
    writeFileSync(path.join(dir, file), lock);

    expect(restores(pm, "dev")).toBe(true);
  });

  it.each([
    [".npmrc", "shared-workspace-lockfile=false\n"],
    ["pnpm-workspace.yaml", "packages:\n  - apps/*\nsharedWorkspaceLockfile: false\n"],
  ])("pnpm restores members with their own lockfile, set in %s", (file, config) => {
    writeFileSync(path.join(dir, "pnpm-lock.yaml"), "importers:\n\n  .: {}\n");
    writeFileSync(path.join(dir, file), config);

    expect(restores("pnpm", "apps/web")).toBe(true);
  });
});
