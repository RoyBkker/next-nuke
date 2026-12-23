import path from "node:path";
import { dirSize } from "./discover.js";
import { isWithin, realPath } from "./safety.js";
import type {
  DeleteTarget,
  NextApp,
  Options,
  ScanResult,
  TargetKind,
} from "./types.js";

export interface PlannedPath {
  readonly path: string;
  readonly kind: TargetKind;
}

/** Normalize path separators so `--exclude apps/web` matches on any platform. */
function normalize(value: string): string {
  return value.split("\\").join("/");
}

/** Accept the spellings a shell produces, such as `./apps/web/`. */
function normalizePattern(pattern: string): string {
  return normalize(pattern).replace(/^(\.\/+)+/, "").replace(/\/+$/, "");
}

/**
 * Does `pattern` cover this app? It matches as a case-sensitive substring of the
 * path relative to the scan root, or as a path to the app or one of its parents,
 * as typed from the current directory. The label of the scan root is its folder
 * name, which is not part of that relative path.
 */
export function isExcludedBy(app: NextApp, pattern: string, scanRoot: string): boolean {
  const needle = normalizePattern(pattern);
  const isText = !["", ".", ".."].includes(needle) && app.dir !== scanRoot;
  const asPath = realPath(pattern) ?? path.resolve(pattern);
  return (
    (isText && normalize(app.label).includes(needle)) ||
    app.dir === asPath ||
    isWithin(app.dir, asPath)
  );
}

/**
 * Drop the apps that any exclude pattern covers. Used before app selection, so it
 * applies to both the interactive checklist and non-interactive (`--yes`) runs.
 */
export function filterExcluded(
  apps: readonly NextApp[],
  patterns: readonly string[],
  scanRoot: string,
): NextApp[] {
  return apps.filter((app) => !patterns.some((p) => isExcludedBy(app, p, scanRoot)));
}

/**
 * Decide which paths to delete from the selected apps + scan result + flags.
 * Pure and deterministic (no filesystem sizing), so it can be unit-tested.
 *
 * - default        → each selected app's whole `.next`
 * - `--cache`       → each selected app's `.next/cache` (apps without one are skipped)
 * - `--full`        → additionally every `node_modules` in scope (workspace-wide)
 * - `--turbo`       → additionally every `.turbo` in scope (workspace-wide), or only
 *                     its cache when it also holds the Remote Cache settings
 *
 * node_modules and .turbo are workspace-wide (not tied to app selection) because
 * a `--full` reinstall and Turbo's cache are shared across the whole workspace.
 */
export function selectTargetPaths(
  apps: readonly NextApp[],
  scan: ScanResult,
  options: Pick<Options, "cache" | "full" | "turbo">,
): PlannedPath[] {
  const planned: PlannedPath[] = [];

  for (const app of apps) {
    if (options.cache) {
      for (const cacheDir of app.cacheDirs) {
        planned.push({ path: cacheDir, kind: "next-cache" });
      }
    } else {
      planned.push({ path: app.nextDir, kind: "next" });
    }
  }

  if (options.full) {
    for (const nm of scan.nodeModulesDirs) {
      planned.push({ path: nm, kind: "node_modules" });
    }
  }

  if (options.turbo) {
    for (const t of scan.turboDirs) {
      planned.push({ path: t, kind: "turbo" });
    }
  }

  // Defensive de-dupe by path, preserving first-seen order.
  const seen = new Set<string>();
  return planned.filter((p) => {
    if (seen.has(p.path)) return false;
    seen.add(p.path);
    return true;
  });
}

/** Attach a measured on-disk size to each planned path. */
export function measureTargets(planned: readonly PlannedPath[]): DeleteTarget[] {
  return planned.map((p) => ({ ...p, size: dirSize(p.path) }));
}
