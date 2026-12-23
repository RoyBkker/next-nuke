# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Guides in `docs/` for clearing the cache, Turborepo, monorepos, CI and AI agents, and reinstalling, plus a CLI reference.
- README section on adding `clean` and `reset` scripts to a project or template.

### Fixed

- `--turbo` and `--full` now work when no `.next` folder exists, if you run them from a Next.js project or a workspace root. They used to print "No .next to clean" and exit 0, so `.turbo` and `node_modules` stayed in place.
- `--full` now reinstalls when `.next` and `node_modules` are both gone.

## [0.3.0] - 2026-12-23

### Added

- Agent skill at `skills/next-nuke/SKILL.md`. Install it with `npx skills add RoyBkker/next-nuke`.
- README section on running `next-nuke` from a coding agent, with a Claude Code permission rule.
- `context7.json`, so Context7 serves the usage docs and leaves out the maintainer notes.

### Fixed

- `next-nuke --dry-run` without a terminal now prints the plan for every app. In a repo with several apps it used to show a checklist nobody could answer, then exit 0 with no plan.
- `next-nuke` without a terminal, `--yes`, or `--dry-run` now exits 1 when there is something to clean. It used to exit 0 without deleting anything, which scripts and agents read as success.

## [0.2.3] - 2026-07-29

### Added

- `clean`, `clear-cache`, and `build-cache` keywords, so the package turns up for the terms people actually search when a `.next` folder has grown too large.

### Changed

- Rewrote the `package.json` description to say what the tool does instead of opening with the npkill comparison, matching the README. It now contains the words people search for (`delete`, `cache`, `clean`), and no longer reads as though a monorepo were required.

## [0.2.2] - 2026-07-26

### Added

- Recorded terminal demo in the README (`assets/demo.gif`), plus the vhs tape and fixture script used to regenerate it. Excluded from the npm tarball by the existing `files` whitelist.
- `CONTRIBUTING.md`, covering local development, the release process (moved out of the README), and how to re-record the demo.
- npm provenance badge.

### Changed

- README now opens with the `rm -rf .next` comparison rather than the npkill one, since that's the alternative most readers are weighing, and explains how Turborepo can restore a deleted `.next` from its cache. Safety moved directly beneath it.

## [0.2.1] - 2026-07-24

### Fixed

- `--cache` now also clears the Next.js 16 dev-server cache at `.next/dev/cache`, not just the build cache at `.next/cache`. On Next.js 16 (`next dev` writes to `.next/dev`), the dev cache is usually the largest one, and `--cache` was silently missing it entirely — so apps whose only cache lived in `.next/dev/cache` were skipped. Both cache locations are now detected and cleared when present.

## [0.2.0] - 2026-07-24

### Added

- `--exclude <pattern>` flag (repeatable) to skip apps whose path contains the pattern. Applies before selection, so it works both interactively and in non-interactive (`--yes` / CI) runs.
- npm downloads, install size, and Node version badges in the README.
- This CHANGELOG.

### Changed

- Bumped CI/release actions to Node 24 runtimes: `checkout` v7, `setup-node` v7, `pnpm/action-setup` v6.

## [0.1.1] - 2026-07-24

### Added

- Automated release pipeline: GitHub Actions CI plus npm OIDC trusted publishing with build provenance.
- `repository`, `homepage`, and `bugs` metadata in `package.json`.
- README badges (npm version, CI, license) and a "Releasing" section.

## [0.1.0] - 2026-07-24

### Added

- Initial release — nuke bloated `.next` folders in Next.js projects and monorepos, then optionally reinstall a fresh instance.
- Default deletes the whole `.next`; `--cache` targets only `.next/cache`.
- `--full` deletes `node_modules` too and reinstalls (package manager detected from the lockfile: pnpm, npm, yarn, or bun).
- `--turbo` clears `.turbo` caches, with an automatic warning whenever a `.turbo` cache is present (Turbo can otherwise restore a stale build).
- `--build`, `--dry-run`, and `--yes` flags.
- Monorepo-aware discovery — downward from the current directory, skipping `node_modules`, requiring a real Next.js project, never following symlinks — with an interactive checklist when multiple apps are found.
- Safety guardrails: refuses to run at `$HOME` or the filesystem root, and only ever deletes `.next`, `node_modules`, `.turbo`, or `.next/cache`.

[Unreleased]: https://github.com/RoyBkker/next-nuke/compare/v0.3.0...HEAD
[0.3.0]: https://github.com/RoyBkker/next-nuke/compare/v0.2.3...v0.3.0
[0.2.3]: https://github.com/RoyBkker/next-nuke/compare/v0.2.2...v0.2.3
[0.2.2]: https://github.com/RoyBkker/next-nuke/compare/v0.2.1...v0.2.2
[0.2.1]: https://github.com/RoyBkker/next-nuke/compare/v0.2.0...v0.2.1
[0.2.0]: https://github.com/RoyBkker/next-nuke/compare/v0.1.1...v0.2.0
[0.1.1]: https://github.com/RoyBkker/next-nuke/releases/tag/v0.1.1
[0.1.0]: https://www.npmjs.com/package/next-nuke/v/0.1.0
