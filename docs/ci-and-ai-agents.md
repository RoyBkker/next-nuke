---
title: "Run next-nuke in CI, scripts, and AI agents"
sidebarTitle: "CI and AI agents"
description: "Run next-nuke without prompts in CI, package.json scripts, and coding agents such as Claude Code."
---

Without a terminal, `next-nuke` never asks a question. Pass `--yes` to delete or `--dry-run` to preview.

| Command | Result without a terminal | Exit code |
| --- | --- | --- |
| `next-nuke --dry-run` | Prints the plan for every app, deletes nothing | 0 |
| `next-nuke --yes` | Deletes the folders in the plan | 0, or 1 if a step failed |
| `next-nuke` | Deletes nothing | 1 if there is something to clean, otherwise 0 |

## GitHub Actions

GitHub-hosted runners start clean, so they rarely need this. On a self-hosted runner that keeps its workspace, clean before the build:

```yaml
- name: Clean Next.js build state
  run: npx --yes next-nuke@latest --turbo --yes
```

The first `--yes` lets `npx` download the package. The second one confirms the deletion.

## package.json scripts

Install `next-nuke` as a dev dependency, then add the scripts:

```json
{
  "scripts": {
    "clean": "next-nuke --turbo --yes",
    "clean:preview": "next-nuke --turbo --dry-run"
  }
}
```

## Claude Code

This rule in `.claude/settings.json` lets Claude Code run `next-nuke` without asking you each time:

```json
{
  "permissions": {
    "allow": ["Bash(npx --yes next-nuke@latest *)"]
  }
}
```

The rule also covers `--full` and `--build`, which run your package manager's install and your `build` script.

The agent skill explains to an agent when to use which flag:

```bash
npx skills add RoyBkker/next-nuke
```
