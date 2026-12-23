import { readdirSync, lstatSync, statSync, readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { isHomeOrAbove } from "./safety.js";
import type {
  InstallRoot,
  NextApp,
  PackageManager,
  ScanResult,
} from "./types.js";

/**
 * Walk `scanRoot` downward, collecting Next.js projects and `.next`,
 * `node_modules`, and `.turbo` directories. Target folders are recorded but never descended into, and
 * symlinked directories are never followed (`Dirent.isDirectory()` is false for
 * symlinks). `.git` is skipped for speed and safety.
 */
export function scan(scanRoot: string): ScanResult {
  const projectDirs: string[] = [];
  const nextDirs: string[] = [];
  const nodeModulesDirs: string[] = [];
  const turboDirs: string[] = [];
  const unreadableDirs: string[] = [];

  const walk = (dir: string): void => {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      unreadableDirs.push(dir);
      return;
    }
    if (isNextProject(dir)) projectDirs.push(dir);
    for (const entry of entries) {
      // Only real directories are candidates; this skips files AND symlinks.
      if (!entry.isDirectory()) continue;
      const full = path.join(dir, entry.name);
      switch (entry.name) {
        case "node_modules":
          nodeModulesDirs.push(full);
          continue; // record, never descend
        case ".next":
          nextDirs.push(full);
          continue;
        case ".turbo":
          // `turbo link` keeps the Remote Cache settings here, so spare that file.
          if (!existsSync(path.join(full, "config.json"))) turboDirs.push(full);
          else if (isRealDir(path.join(full, "cache"))) turboDirs.push(path.join(full, "cache"));
          continue;
        case ".git":
          continue; // never descend into VCS internals
        default:
          walk(full);
      }
    }
  };

  walk(path.resolve(scanRoot));
  return { projectDirs, nextDirs, nodeModulesDirs, turboDirs, unreadableDirs };
}

interface PackageJson {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  scripts?: Record<string, string>;
  workspaces?: string[] | { packages?: string[] };
}

/** Read `dir`'s package.json. Null when it is missing or malformed. */
export function readPackageJson(dir: string): PackageJson | null {
  try {
    const text = readFileSync(path.join(dir, "package.json"), "utf8");
    return JSON.parse(text.replace(/^\uFEFF/, "")) as PackageJson | null;
  } catch {
    return null;
  }
}

const NEXT_CONFIGS = [
  "next.config.js",
  "next.config.mjs",
  "next.config.ts",
  "next.config.mts",
  "next.config.cjs",
];

/**
 * A `.next` folder only counts if it sits beside a real Next.js project: a
 * `next.config.*`, or a `package.json` that depends on `next`. Prevents nuking
 * some unrelated folder that merely happens to be named `.next`.
 */
export function isNextProject(dir: string): boolean {
  for (const config of NEXT_CONFIGS) {
    if (existsSync(path.join(dir, config))) return true;
  }
  const pkg = readPackageJson(dir);
  return Boolean(pkg?.dependencies?.["next"] || pkg?.devDependencies?.["next"]);
}

/** Is `dir` the root of an npm, Yarn, Bun, or pnpm workspace? */
export function isWorkspaceRoot(dir: string): boolean {
  try {
    // Without `packages`, this file only holds pnpm settings for one project.
    const config = readFileSync(path.join(dir, "pnpm-workspace.yaml"), "utf8");
    if (/^(["']?)packages\1\s*:/m.test(config)) return true;
  } catch {
    // no pnpm-workspace.yaml
  }
  const workspaces = readPackageJson(dir)?.workspaces;
  const globs = Array.isArray(workspaces) ? workspaces : workspaces?.packages;
  return Array.isArray(globs) && globs.length > 0;
}

/** Recursively sum the size of real files under `dir` (symlinks not followed). */
export function dirSize(dir: string): number {
  let total = 0;
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return 0;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      total += dirSize(full);
    } else if (entry.isFile()) {
      try {
        total += statSync(full).size;
      } catch {
        /* vanished between readdir and stat — ignore */
      }
    }
    // symlinks and other entry types contribute 0 (not followed)
  }
  return total;
}

/** Is `p` a folder, and not a symlink to one? */
function isRealDir(p: string): boolean {
  try {
    return lstatSync(p).isDirectory();
  } catch {
    return false;
  }
}

/**
 * Cache locations relative to `.next`, in the order they should be listed.
 * `cache` is the build cache (all Next versions); `dev/cache` is the dev-server
 * cache introduced in Next.js 16 (`next dev` now writes to `.next/dev`).
 */
const CACHE_SUBPATHS = ["cache", "dev/cache"];

/** Build a NextApp descriptor from a discovered `.next` directory. */
export function toNextApp(nextDir: string, scanRoot: string): NextApp {
  const dir = path.dirname(nextDir);
  const cacheDirs = CACHE_SUBPATHS.map((sub) => path.join(nextDir, sub)).filter(
    (cacheDir) => isRealDir(path.dirname(cacheDir)) && isRealDir(cacheDir),
  );
  const rel = path.relative(path.resolve(scanRoot), dir);
  return {
    dir,
    nextDir,
    cacheDirs,
    label: rel === "" ? path.basename(dir) : rel,
  };
}

/** Lockfile name → package manager. */
const LOCKFILES: ReadonlyArray<readonly [string, PackageManager]> = [
  ["pnpm-lock.yaml", "pnpm"],
  ["package-lock.json", "npm"],
  ["npm-shrinkwrap.json", "npm"],
  ["yarn.lock", "yarn"],
  ["bun.lockb", "bun"],
  ["bun.lock", "bun"],
];

/** The nearest folder above `start` that holds a `.turbo` folder. */
export function turboRootAbove(start: string): string | undefined {
  for (let dir = path.dirname(start); !isHomeOrAbove(dir); dir = path.dirname(dir)) {
    if (isRealDir(path.join(dir, ".turbo"))) return dir;
  }
  return undefined;
}

function packageManagersIn(dir: string): PackageManager[] {
  const found = new Set<PackageManager>();
  for (const [file, pm] of LOCKFILES) {
    if (existsSync(path.join(dir, file))) found.add(pm);
  }
  return [...found];
}

/** Discriminated outcome of locating the install root / package manager. */
export type InstallRootResult =
  | { ok: true; root: InstallRoot }
  | { ok: false; reason: "none" }
  | { ok: false; reason: "ambiguous"; dir: string; found: PackageManager[] };

/**
 * Find the nearest install root by walking UP from the scan root until a
 * lockfile is found. Read-only: this only decides *where* a reinstall would
 * run, never what gets deleted. The nearest lockfile-bearing directory wins; if
 * that directory has conflicting lockfiles, the result is `ambiguous` and the
 * caller must refuse to reinstall rather than guess. The walk stops below the
 * home directory. Above a project it only accepts a workspace root, because an
 * install anywhere else does not restore the project's node_modules.
 */
export function detectInstallRoot(scanRoot: string): InstallRootResult {
  const start = path.resolve(scanRoot);
  let aboveProject = false;
  for (let dir = start; !isHomeOrAbove(dir); dir = path.dirname(dir)) {
    if (aboveProject && !isWorkspaceRoot(dir)) continue;
    aboveProject ||= existsSync(path.join(dir, "package.json"));
    const pms = packageManagersIn(dir);
    if (pms.length === 1) {
      return {
        ok: true,
        root: { dir, pm: pms[0]!, aboveScanRoot: dir !== start },
      };
    }
    if (pms.length > 1) {
      return { ok: false, reason: "ambiguous", dir, found: pms };
    }
  }
  return { ok: false, reason: "none" };
}

/**
 * Does an install in `root` restore the node_modules folder in `dir`? A folder
 * without a package.json belongs to the project above it.
 */
export function installRestores(root: InstallRoot, dir: string): boolean {
  let project = dir;
  while (project !== root.dir && !existsSync(path.join(project, "package.json"))) {
    project = path.dirname(project);
  }
  if (project === root.dir) return true;
  if (!isWorkspaceRoot(root.dir)) return false;

  const member = path.relative(root.dir, project).split(path.sep).join("/");
  return LOCKFILES.some(([file]) => {
    const lock = readText(path.join(root.dir, file));
    return lock !== null && listsMember(root.dir, file, lock, member);
  });
}

function readText(file: string): string | null {
  try {
    return readFileSync(file, "utf8").replaceAll("\r\n", "\n");
  } catch {
    return null;
  }
}

/**
 * Looks only at the entries that name a workspace member, because a folder can
 * share its name with a package. True when the lockfile has no readable list.
 */
function listsMember(rootDir: string, file: string, lock: string, member: string): boolean {
  switch (file) {
    case "pnpm-lock.yaml":
      return (
        [`\n  ${member}:`, `\n  '${member}':`].some(
          (key) => lock.includes(`${key}\n`) || lock.includes(`${key} {}`),
        ) || hasUnsharedPnpmLockfiles(rootDir)
      );
    case "yarn.lock": // Yarn 1 lists no members
      return lock.includes("# yarn lockfile v1") || lock.includes(`@workspace:${member}"`);
    case "bun.lock": { // members sit next to the root entry, which has an empty name
      const indent = /\n( *)"": \{/.exec(lock)?.[1] ?? "";
      return lock.includes(`\n${indent}"${member}": {`);
    }
    case "bun.lockb": // binary
      return true;
    default:
      try {
        const { packages } = JSON.parse(lock) as { packages?: object };
        return !packages || Object.hasOwn(packages, member);
      } catch {
        return true;
      }
  }
}

/** With this setting every member has its own lockfile, and one install covers them all. */
function hasUnsharedPnpmLockfiles(rootDir: string): boolean {
  return (
    /^shared-workspace-lockfile\s*=\s*false/m.test(readText(path.join(rootDir, ".npmrc")) ?? "") ||
    /^sharedWorkspaceLockfile:\s*false/m.test(
      readText(path.join(rootDir, "pnpm-workspace.yaml")) ?? "",
    )
  );
}
