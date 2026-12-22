# Contributing

Thanks for helping. This library has one maintainer, so small, focused pull requests move fastest.

## Set up

```bash
git clone https://github.com/Neurotech-HQ/ghala-js-sdk.git
cd ghala-js-sdk
npm ci
npm run lint && npm run typecheck && npm test
```

To work on the SDK you need Node 22 or newer (the test runner needs it); the built package runs on Node 18 or newer. The tests run offline against a fake `fetch`. To also send through the sandbox, set `GHALA_TEST_KEY` to a `ghala_test_` key. Never put a real key in code, a test, an issue or a log.

## Before you open a pull request

- Add or change a test for what you changed. A bug fix gets a test that fails without the fix.
- Run `npm run lint`, `npm run typecheck`, `npm test` and `npm run build`.
- Update the README if how the library is used changes, and add a line to `CHANGELOG.md`.
- If the API changed, run `python3 scripts/sync-spec.py path/to/openapi.yaml`, follow what it reports, regenerate the types with `SPEC=path/to/openapi.yaml npm run generate`, and refresh the snapshot with `--write`. A new field is either typed on its model or listed under `raw_only` in `spec/operations.json`.
- A change that breaks existing code needs a note in `MIGRATION.md`.
- Keep docs and messages short and plain.

## Releasing

The maintainer bumps `version` in `package.json` and `VERSION` in `src/version.ts`, updates `CHANGELOG.md`, then pushes a tag such as `v0.1.1`. The release workflow checks the tag matches the version, runs the checks, publishes to npm with provenance and creates the GitHub release. The npm token lives only in the repository secret `NPM_TOKEN`.
