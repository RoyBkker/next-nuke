---
name: next-nuke
description: Clears Next.js build state with the next-nuke CLI instead of rm -rf. Use when a Next.js app serves a stale build, when .next or its cache is corrupt or too large, when Turborepo restores an old build, or when node_modules needs a clean reinstall in a Next.js repo.
---

# Clean a Next.js project with next-nuke

`next-nuke` deletes only `.next`, `.next/cache`, `.next/dev/cache`, `.turbo`, `.turbo/cache`, and `node_modules` folders inside the directory you give it. It skips symlinks and refuses to run at the home directory or the filesystem root.

1. Stop any running `next dev` server for the apps you will clean. Ask first if you did not start it.
2. Pick the flags for the problem:

   | Problem | Flags |
   | --- | --- |
   | Stale or corrupt build | none |
   | Stale build in a Turborepo | `--turbo` |
   | Low disk space, keep the build | `--cache` |
   | Broken dependencies | `--full` (deletes `node_modules` and reinstalls) |

3. Preview the plan. This deletes nothing:

   ```bash
   npx --yes next-nuke@latest --turbo --dry-run
   ```

4. If the plan lists an app that the user did not ask to clean, add `--exclude <part-of-path>`.
5. Run the same command with `--yes` in place of `--dry-run`:

   ```bash
   npx --yes next-nuke@latest --turbo --yes
   ```

Run each `next-nuke` command on its own. Do not chain it with `;`, `&&`, or a pipe, because a permission rule for `next-nuke` does not cover the other commands. The output already lists each deleted folder.

The first `--yes` belongs to `npx` and accepts the download. The last `--yes` belongs to `next-nuke` and confirms the deletion.

Use `--full` only when dependencies are the problem. It needs exactly one lockfile type, that package manager, and network access.

Exit code 0 means that the run finished, or that there was nothing to clean. Exit code 1 means that it refused to run, or that a deletion, install, or build failed or could not start. On failure, read the message and fix the cause it names.
