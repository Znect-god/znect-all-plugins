# Third-party notices — Znect CI Bridge
Updated 2026-11-26. Preliminary inventory from the checked-in lockfiles at 80a21eb30cac31bfdba5420378c36fbd723151bf; not a complete license compliance report.
 
The maintainer-approved Znect Non-Commercial License 1.1 (ZNCL-1.1) applies only to original materials that their holders may license. Third-party packages retain their original licenses. The source candidate does not include installed node_modules. Installing dependencies retrieves packages independently under their own terms. Do not label every dependency as proprietary Znect material.
 
| Lockfile | Declared package license expressions and counts (excluding root package) |
| --- | --- |
| package-lock.json (combined) | MIT 178; Apache-2.0 27; MIT OR Apache-2.0 4; LGPL-3.0-or-later 10; Apache-2.0 AND LGPL-3.0-or-later AND MIT 1; Apache-2.0 AND LGPL-3.0-or-later 3; CC0-1.0 1; CC-BY-4.0 1; ISC 6; BSD-3-Clause 2; MPL-2.0 12; MIT-0 1; 0BSD 1 |
| editions/standard/package-lock.json | MIT 98; Apache-2.0 23; MIT OR Apache-2.0 4; LGPL-3.0-or-later 10; Apache-2.0 AND LGPL-3.0-or-later AND MIT 1; Apache-2.0 AND LGPL-3.0-or-later 3; CC0-1.0 1; ISC 3; BSD-3-Clause 1; MPL-2.0 12; 0BSD 1 |
| editions/mcp/package-lock.json | MIT 36; Apache-2.0 4 |
 
Counts include optional and platform-specific packages and development tooling, not just the code bundled into the deployed runtime. License expressions are taken from metadata, not independently verified against upstream license files. Examples requiring special attention: sharp/libvips optional packages (LGPL and mixed expressions), lightningcss platform packages (MPL), caniuse-lite (CC-BY), and packages with alternative licenses. No undocumented license fields were observed in these three lockfiles; that does not establish full compliance.
 
Before an authorized distribution: confirm ownership and provenance of original project code; review exact installed and shipped dependency inventory/SBOM for each platform; collect original license texts, copyright/attribution notices and applicable NOTICE files; verify bundled output, source availability, modifications and relinking obligations where required; preserve notices with the distributed materials. Review any separately incorporated source, icons, fonts or documentation as well. npm audit is a vulnerability check, not a license audit. Never infer permission to redistribute proprietary materials from a public repository or from successful CI.
 
For exact dependency versions use the corresponding package-lock.json. No third-party license text is replaced by this notice. This file must accompany the applicable ZNCL-1.1 license and does not resolve the public release gate.

## Runtime versus installation evidence (29 November 2026)

Source archives do not redistribute installed node_modules. The engineering workflow separately collects original notice files and classifies executable Worker bundle contributions using exact build metadata for Standard, Combined and staged Public. This classification never declares legal compliance: an installed package absent from observed bundle bytes may still require notices in another distribution, and external imports, source maps, platform binaries and separately installed MCP dependencies require independent review. The standalone MCP package is installed from its own lock; do not treat a Worker bundle report as MCP coverage. Preserve upstream license texts and notices when distributing any actual dependency code. See documentation/RELEASE_AUDIT.md.
