# AGENTS.md - slack-health-score

Instructions for AI coding agents working on this repository.

## Project Overview

Slack Health Score is a GitHub Action that reports a rough code quality score as a GitHub Check. Written in JavaScript for Node.js, it counts problematic comments (`TODO`, `HACK`, `FIXME`) in the files it scans and, when given a Codecov API token, the lines of code missing test coverage. See the [README](README.md) for the action's inputs and an example workflow.

## Development Commands

Use the Node.js version in `.nvmrc`. The `engines` field in `package.json` sets the minimum.

### Installing

```bash
npm ci                  # Install dependencies from package-lock.json
```

### Building

```bash
npm run build           # Bundle src/ into dist/ with ncc
```

`dist/` is gitignored. The release workflow builds it and commits it to the release tag, so never commit `dist/` on a branch.

### Testing

```bash
npm test                # Run the linter, then the unit tests
npm run test:node       # Run the unit tests only, with coverage
```

Coverage is written to `test/coverage.txt` in lcov format, which CI uploads to Codecov.

### Linting and Formatting

```bash
npm run lint            # Check formatting and lint rules with Biome
npm run lint:fix        # Apply Biome fixes and formatting
```

### Running the Action Locally

Maintainers can run the action against a mocked event with `npm run local`, which needs [nektos/act](https://github.com/nektos/act) and a `.github/workflows/local/.env` file with secrets. See [`.github/workflows/local/README.md`](.github/workflows/local/README.md). Prefer the unit tests to check a change.

## Architecture

### Project Structure

```
src/
  ├── index.js                 Entry point: compiles the score, then reports it
  ├── health-score.js          Reads action inputs and combines the score components
  ├── report.js                Creates the GitHub Check with the score
  ├── get-sha.js               Finds the commit SHA for the triggering event
  ├── types.js                 JSDoc type definitions
  ├── helpers/                 Input parsing and Check annotation helpers
  └── score_components/
      ├── coverage.js          Fetches uncovered lines from the Codecov API
      └── find-problematic-comments.js  Greps for TODO, HACK, and FIXME comments

test/                          Unit tests, mirroring src/
  └── stubs/stubs.js           Shared mocks for core, github, and other dependencies
action.yml                     Action inputs and the node24 runtime
```

### Key Patterns

**Injected dependencies**: `src/index.js` passes `childProcess`, `fs`, `fetch`, and `getSHA` to `hs.compile` as a `deps` object, along with `@actions/core` and `@actions/github`. Tests replace each of these with mocks. A new external call should come in through `deps` rather than an import, so tests can mock it.

**JSDoc types**: The source is plain JavaScript (ES modules) with JSDoc `@param`, `@returns`, and `@typedef` annotations. Keep them on new functions.

### Testing

- Tests use the Node.js built-in test runner (`node:test`) and `node:assert`.
- Test files are named `*-test.js` and live in `test/`, mirroring the `src/` folder they cover.
- `test/health-score-test.js` uses the shared mocks: it calls `mocks.reset()` in `beforeEach` and sets action inputs through `mocks.inputs`. The component tests build their own local mocks.

## Code Style

- Biome (`biome.json`) formats with spaces and single quotes, and runs the recommended lint rules plus a set of style rules.
- Biome also organizes imports.
- Commit titles and PR titles use conventional commits (`feat:`, `fix:`, `docs:`, `ci:`, `build:`, `chore:`).

## Changesets

Changes that affect people using the action include a changeset from `npm run changeset`. Updates to documentation, tests, or CI might not need one. Merging changesets to `main` opens or updates the release PR. See the [maintainers guide](.github/maintainers_guide.md#changesets).

## Repo Traps

- **This repo scores itself.** The `health-score` job in `.github/workflows/test.yml` runs the action on `src/`, so every new `TODO`, `HACK`, or `FIXME` comment in `src/` lowers this repo's own score.
- **Run `npm run build` before testing the action in a workflow.** `action.yml` runs `dist/index.js`, which only exists after a build.
- **The CI health score job needs repository secrets and `checks: write`.** GitHub withholds both from `pull_request` runs on forks, so on a fork PR the job passes without posting a Health Score check.

## Important Configuration Files

- `action.yml` - Action inputs and runtime
- `biome.json` - Formatter and linter configuration
- `codecov.yml` - Codecov coverage thresholds
- `.changeset/` - Pending changesets and their configuration
- `.github/workflows/test.yml` - Lint, unit tests, coverage upload, and the self health score
- `.github/workflows/release.yml` - Release PRs, builds, and publishing
- `.github/maintainers_guide.md` - Release steps and issue labels
