# Znect CI Bridge
**Version 0.1.0 — engineering candidate. Not a public 1.0 release.**

CIBridge observes existing CircleCI projects: runs, workflows, failed job logs, test reports, supported diagnostic text artifacts and reviewed JSON exports. It does not start, retry, cancel or approve builds. Standard (Cloudflare Worker/REST/dashboard) and standalone MCP (Node.js) can work independently; a combined Worker is retained. No Znect Build, Forge or mandatory AI subscription is required.

This main-branch folder is a catalog and rights record, not an installable source tree.

- [Current source and README](https://github.com/Znect-god/znect-all-plugins/tree/ci-bridge/plugins/znect-ci-bridge)
- [Universal setup and user guide (Russian)](https://github.com/Znect-god/znect-all-plugins/blob/ci-bridge/plugins/znect-ci-bridge/documentation/START_HERE.md)
- [Project registry format](https://github.com/Znect-god/znect-all-plugins/blob/ci-bridge/plugins/znect-ci-bridge/documentation/PROJECT_REGISTRY.md)
- [Engineering acceptance matrix](https://github.com/Znect-god/znect-all-plugins/blob/ci-bridge/plugins/znect-ci-bridge/documentation/RELEASE_ACCEPTANCE_MATRIX.md)
- [Recovery and rollback](https://github.com/Znect-god/znect-all-plugins/blob/ci-bridge/plugins/znect-ci-bridge/documentation/RECOVERY_AND_ROLLBACK.md)

For a trusted administrator-configured instance, use its HTTPS address and authorized access token. Do not send credentials in chats or reuse the maintainer's infrastructure. For self-hosting, use the installation guide and an accepted exact source SHA. The service is not an open multi-tenant SaaS.

## Evidence and limits
[Engineering run 45873764843](https://github.com/Znect-god/znect-all-plugins/actions/runs/45873764843) succeeded at 13ab530e86d4b7449c2dcf89cdfc327df5587562 (375 core tests reported by the engineering README, independent runtime packages and unified candidate checks). Combined Worker deployment and selected live CircleCI reads are recorded in the source acceptance matrix. Independent live deployments, external AI OAuth, full diagnostic coverage, device and public distribution acceptance remain open. Historical results do not prove the latest source is fully tested.

## License and rights
[Znect Beta License 1.0 (ZBL-1.0)](LICENSE.md): non-commercial personal, education, research and evaluation only. Business and client work, commercial use, redistribution and public hosting require prior written permission, subject to mandatory law and independently granted rights. Source-available, not open-source. Public release remains pending. [Third-party notices](THIRD_PARTY_NOTICES.md), [Copyright](COPYRIGHT.md), [Authors](AUTHORS.md), [Provenance](PROVENANCE.md), [IP record](IP_RECORD.json). The internal IP record is not an official registration or proof of ownership.

Technical ID: znect-ci-bridge. Source branch: ci-bridge. Original [prototype entry](https://github.com/Znect-god/znect-all-plugins/blob/aef27df2096ec74c79dc48b598a08b8161bc6c2e/plugins/znect-ci-bridge/README.md) is historical.
