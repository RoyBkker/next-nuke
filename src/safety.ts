import { homedir } from "node:os";
import { realpathSync, statSync } from "node:fs";
import path from "node:path";

/**
 * Thrown for expected, user-facing safety violations (bad scan root, illegal
 * delete target). Distinct from unexpected runtime errors so the CLI can print
 * a clean message instead of a stack trace.
 */
export class SafetyError extends Error {
  override readonly name = "SafetyError";
}

/** Directory basenames next-nuke is ever allowed to delete. */
const ALLOWED_BASENAMES = new Set([".next", "node_modules", ".turbo"]);

/** Is `child` strictly inside `parent`? (Not equal, not an escape via `..`.) */
export function isWithin(child: string, parent: string): boolean {
  const rel = path.relative(parent, child);
  return (
    rel.length > 0 &&
    rel !== ".." &&
    !rel.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(rel)
  );
}

/** Follow symlinks and fix letter case. Undefined when the path does not exist. */
export function realPath(p: string): string | undefined {
  try {
    return realpathSync.native(p);
  } catch {
    return undefined;
  }
}

function isSameFolder(a: string, b: string): boolean {
  try {
    const [x, y] = [a, b].map((p) => statSync(p, { bigint: true }));
    return x!.dev === y!.dev && x!.ino === y!.ino;
  } catch {
    return false;
  }
}

/**
 * Is `dir` home, above home, or the filesystem root? Compares folders instead of
 * path text, because macOS also shows home under /System/Volumes/Data.
 */
export function isHomeOrAbove(dir: string): boolean {
  const home = realPath(homedir()) ?? homedir();
  const names = path.relative(path.parse(home).root, home).split(path.sep);
  return (
    dir === path.parse(dir).root ||
    [...names, ""].some((_, i) => isSameFolder(path.join(dir, ...names.slice(i)), home))
  );
}

/**
 * INVARIANT #1 — where we are allowed to operate.
 *
 * Refuse to run against the filesystem root, the user's home directory, or any
 * ancestor of home (e.g. `/Users`). Running there would let a single confirm
 * wipe build artifacts across every project on the machine — far outside the
 * "reset the project I'm standing in" contract.
 *
 * Returns the real path, so a symlink to home is refused like home itself.
 */
export function resolveScanRoot(input: string): string {
  const resolved = realPath(path.resolve(input));
  if (resolved === undefined) {
    throw new SafetyError(`Path does not exist: ${path.resolve(input)}`);
  }
  if (!statSync(resolved).isDirectory()) {
    throw new SafetyError(`Not a directory: ${resolved}`);
  }
  if (isHomeOrAbove(resolved)) {
    throw new SafetyError(
      `Refusing to run at ${resolved}. It is the filesystem root, your home directory, or a folder that contains it. Run inside a project.`,
    );
  }
  return resolved;
}

/**
 * INVARIANT #2 — what we are allowed to delete.
 *
 * A path may be deleted only if it is absolute, strictly inside the scan root,
 * and is either an allowed build/deps folder (`.next`, `node_modules`,
 * `.turbo`) or a cache in one (`.next/cache`, `.turbo/cache`). Any other path — a source file, a
 * document, an unexpected name — is rejected before `rm` is ever called.
 *
 * Throws SafetyError on violation; this is the last line of defense and is
 * checked immediately before every deletion.
 */
export function assertSafeToDelete(targetPath: string, scanRoot: string): void {
  const resolved = path.resolve(targetPath);

  if (!path.isAbsolute(resolved)) {
    throw new SafetyError(`Refusing non-absolute target: ${targetPath}`);
  }
  if (resolved === path.resolve(scanRoot)) {
    throw new SafetyError(`Refusing to delete the scan root itself: ${resolved}`);
  }
  if (!isWithin(resolved, path.resolve(scanRoot))) {
    throw new SafetyError(
      `Refusing target outside scan root: ${resolved} (scan root: ${scanRoot})`,
    );
  }

  // A symlink on the way to the target would move the deletion somewhere else.
  const realParent = realPath(path.dirname(resolved));
  const realRoot = realPath(scanRoot);
  if (
    realParent !== undefined &&
    realRoot !== undefined &&
    realParent !== realRoot &&
    !isWithin(realParent, realRoot)
  ) {
    throw new SafetyError(
      `Refusing target that leads outside the scan root through a symlink: ${resolved}`,
    );
  }

  const base = path.basename(resolved);
  const parentBase = path.basename(path.dirname(resolved));
  const grandParentBase = path.basename(path.dirname(path.dirname(resolved)));
  const isAllowedFolder = ALLOWED_BASENAMES.has(base);
  // Allow the build cache (`.next/cache`) and the Next.js 16 dev cache
  // (`.next/dev/cache`) — but nothing else named "cache".
  const isNextCache =
    base === "cache" &&
    (parentBase === ".next" ||
      (parentBase === "dev" && grandParentBase === ".next"));

  const isTurboCache = base === "cache" && parentBase === ".turbo";

  if (!isAllowedFolder && !isNextCache && !isTurboCache) {
    throw new SafetyError(
      `Refusing to delete unexpected path (not .next / node_modules / .turbo / .next[/dev]/cache / .turbo/cache): ${resolved}`,
    );
  }
}
