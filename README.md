# Znect All Plugins

**07.12.2026 — current owner decision / действующее решение владельца.** For Znect Cibridge development, acceptance and deployment use only `ci-bridge-2.0`, path `plugins/znect-ci-bridge`; verify actual 2.0 runtime identity and authorization before reading. Astra and other agents must not automatically fall back to 1.0/Public Candidate, replay legacy requests, or develop from main/archive/old refs. If a valid 2.0 connection is unavailable, record a blocker; use only separately authorized evidence, never guess credentials. Existing live 1.0 infrastructure is not shut down by source archival; migration and rollback verification are separate release gates. External users choose their own authorized deployment. All five obsolete refs, including experimental, are frozen and prepared for later deletion, not deleted. Other projects are unaffected. [Archive and deletion queue](https://github.com/Znect-god/znect-all-plugins/blob/main/archives/cibridge/README.md).


**The shared plugin library for the Znect ecosystem.**

This repository is the central home for Znect plugins, integrations, developer tools, experiments, and reusable components. It intentionally keeps projects at different maturity levels in one place, while clearly identifying their status and limitations.

> **Repository policy:** experimental work may be stored here, but it must never be presented as stable or production-ready until it has passed the documented review and testing process.

## Repository map

```text
plugins/                 Individual plugin projects
  znect-ci-bridge/       Cloudflare Worker / private Browser API for read-only CircleCI diagnostics (in-development)
documentation/           Repository-wide standards and guides
templates/               Starter files for new plugins
```

## Plugin maturity statuses

| Status | Meaning |
|---|---|
| `prototype` | Early proof of concept; incomplete and not production-ready |
| `in-development` | Actively being implemented; interfaces or behavior may change |
| `testing` | Feature-complete candidate undergoing documented tests |
| `stable` | Reviewed, tested, documented, and suitable for its declared use |
| `deprecated` | Retained for reference but no longer recommended; migration guidance should be provided |

A status describes maturity, not a guarantee of security. Each plugin must document its own risks and supported environments.

## Plugin directory

| Plugin | Status | Current version | Purpose |
|---|---|---:|---|
| [Znect CI Bridge](plugins/znect-ci-bridge/) | `in-development` | `2.0.0` | Read-only CircleCI diagnostics, webhook inbox and private assistant-report API |

## Required information for every plugin

Each plugin folder should contain:
- `README.md` — purpose, setup, usage, support, limitations, and testing evidence.
- `plugin.json` — machine-readable metadata and maturity status.
- `CHANGELOG.md` — version history and notable changes.
- Source code and tests, when available.
- A license or an explicit note that licensing has not yet been decided.

See [Plugin documentation](documentation/README.md), [the plugin standard](documentation/PLUGIN_STANDARD.md), and [the lifecycle guide](documentation/PLUGIN_LIFECYCLE.md).

## Security and secrets

Never commit API tokens, passwords, private keys, personal data, production credentials, or unredacted logs. Use the secret-management facility of the deployment platform. See [Security policy](documentation/SECURITY.md).

## Contributing

Changes should be focused, documented, and reviewable. Do not silently promote a plugin's status. Stable status requires evidence; see [CONTRIBUTING.md](CONTRIBUTING.md).

## Licensing

No repository-wide open-source license has been selected yet. Until a license is added, do not assume that the code may be reused, redistributed, or sublicensed merely because this repository is public. Each plugin's licensing terms must be made explicit before public release.
