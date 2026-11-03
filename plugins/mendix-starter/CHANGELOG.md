# Changelog

## 1.0.0 (2026-11-03)

- **Split from the suite.** mendix-starter is now only new-app setup and the add-ons, and needs
  `mendix-agentic` 1.x, which installing it brings. Its setup steps call the suite's scripts through
  `scripts/suite.mjs`. A new workspace adds the `mendix-agentic` marketplace and installs
  `mendix-starter@mendix-agentic`. History before 1.0.0 is in the suite's `CHANGELOG.md`.
