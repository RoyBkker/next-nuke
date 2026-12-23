/** Supported Node package managers, detected from their lockfile. */
export type PackageManager = "pnpm" | "npm" | "yarn" | "bun";

/** The kind of folder a deletion target represents. */
export type TargetKind = "next" | "next-cache" | "node_modules" | "turbo";

/** A single Next.js app discovered on disk, with its build output. */
export interface NextApp {
  /** Absolute path to the project root (the dir that owns the `.next`). */
  readonly dir: string;
  /** Absolute path to the `.next` folder. */
  readonly nextDir: string;
  /**
   * Absolute paths to every cache folder this app has. Next.js < 16 uses
   * `.next/cache`; Next.js 16+ additionally stores the dev cache in
   * `.next/dev/cache`. Only the ones that exist are included.
   */
  readonly cacheDirs: readonly string[];
  /** Human-friendly label for prompts (relative to the scan root). */
  readonly label: string;
}

/** A concrete folder scheduled for deletion. */
export interface DeleteTarget {
  readonly path: string;
  readonly kind: TargetKind;
  /** Size in bytes (best-effort; symlinked/unreadable entries counted as 0). */
  readonly size: number;
}

/** Where and how a `--full` reinstall would run. */
export interface InstallRoot {
  readonly dir: string;
  readonly pm: PackageManager;
  /** True when `dir` sits above the scan root (i.e. a parent workspace). */
  readonly aboveScanRoot: boolean;
}

/** Raw result of walking the filesystem below the scan root. */
export interface ScanResult {
  /** Next.js projects, including those without a `.next` folder. */
  readonly projectDirs: string[];
  readonly nextDirs: string[];
  readonly nodeModulesDirs: string[];
  readonly turboDirs: string[];
  /** Folders that could not be opened, so anything inside them is unknown. */
  readonly unreadableDirs: string[];
}

/** Parsed + validated command-line options. */
export interface Options {
  readonly scanRoot: string;
  readonly full: boolean;
  readonly cache: boolean;
  readonly turbo: boolean;
  readonly build: boolean;
  readonly dryRun: boolean;
  readonly yes: boolean;
  readonly exclude: readonly string[];
}
