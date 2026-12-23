---
title: "next-nuke CLI reference"
sidebarTitle: "CLI reference"
description: "Every next-nuke option, what the tool can delete, and its exit codes."
---

`next-nuke` is a command-line tool. It has no JavaScript API to import. It needs Node.js 20 or later.

```bash
next-nuke [path] [options]
```

`path` is the directory to search. The default is the current directory. `next-nuke` accepts one path and refuses a second one.

## Options

| Option | Effect |
| --- | --- |
| none | Delete each selected app's `.next` folder |
| `--cache` | Delete only `.next/cache` and `.next/dev/cache` |
| `--full` | Also delete every `node_modules` folder in scope, then reinstall |
| `--turbo` | Also delete every `.turbo` folder in scope. If it holds a `config.json` with Remote Cache settings, delete only `.turbo/cache` |
| `--build` | Run the root `build` script after cleaning, also when there was nothing to clean |
| `--exclude <text>` | Skip apps whose path contains the text, or that are at that path. Repeatable |
| `--dry-run` | Print the plan and delete nothing |
| `-y`, `--yes` | Select every app and skip the confirmation |
| `-h`, `--help` | Print the help text |
| `-v`, `--version` | Print the version |

## Run it with your package manager

```bash
npx next-nuke
pnpm dlx next-nuke
yarn dlx next-nuke
bunx next-nuke
```

## What it can delete

`next-nuke` deletes only folders named `.next`, `node_modules`, or `.turbo`, and the caches `.next/cache`, `.next/dev/cache`, and `.turbo/cache`. Each folder must be inside the directory you pass. It skips symlinks.

It refuses to run in your home directory, in a parent of your home directory, or at the filesystem root. A symlink to one of these is refused too.

A custom `distDir` from `next.config.js` is not supported. `next-nuke` looks for `.next` only.

## Exit codes

| Code | Meaning |
| --- | --- |
| 0 | The run finished, you cancelled it, or there was nothing to clean |
| 1 | It refused to run, or a deletion, install, or build failed or could not start |
| 130, 143 | You stopped it with Ctrl-C (130), or another process stopped it with SIGTERM (143). Folders that were already deleted stay deleted |
