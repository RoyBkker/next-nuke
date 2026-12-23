---
title: "next-nuke CLI reference"
sidebarTitle: "CLI reference"
description: "Every next-nuke option, what the tool can delete, and its exit codes."
---

`next-nuke` is a command-line tool. It has no JavaScript API to import. It needs Node.js 20 or later.

```bash
next-nuke [path] [options]
```

`path` is the directory to search. The default is the current directory.

## Options

| Option | Effect |
| --- | --- |
| none | Delete each selected app's `.next` folder |
| `--cache` | Delete only `.next/cache` and `.next/dev/cache` |
| `--full` | Also delete every `node_modules` folder in scope, then reinstall |
| `--turbo` | Also delete every `.turbo` folder in scope |
| `--build` | Run the root `build` script after cleaning |
| `--exclude <text>` | Skip apps whose path contains the text. Repeatable |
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

`next-nuke` deletes only folders named `.next`, `node_modules`, or `.turbo`, and the caches `.next/cache` and `.next/dev/cache`. Each folder must be inside the directory you pass. It skips symlinks.

It refuses to run in your home directory, in a parent of your home directory, or at the filesystem root.

A custom `distDir` from `next.config.js` is not supported. `next-nuke` looks for `.next` only.

## Exit codes

| Code | Meaning |
| --- | --- |
| 0 | The run finished, you cancelled it, or there was nothing to clean |
| 1 | It refused to run, or a deletion, install, or build failed |
