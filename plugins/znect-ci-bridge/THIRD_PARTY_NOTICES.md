# Third-party notices — Znect CI Bridge
Updated 2026-12-06. Current declared lockfile metadata checked at 65b6a03e714110de1b87312e16c471d136fad6ee (exact hosted runtime fe0227b463dbe2673d34e06ebffdab6713d38869 has identical locks). This is not a complete license compliance report.
 
The maintainer-approved Znect Non-Commercial License 1.1 (ZNCL-1.1) applies only to original materials that their holders may license. Third-party packages retain their original licenses. The source candidate does not include installed node_modules. Installing dependencies retrieves packages independently under their own terms. Do not label every dependency as proprietary Znect material.
 
| Lockfile | Declared package license expressions and counts (excluding root package) |
| --- | --- |
| package-lock.json (combined) | MIT 179; Apache-2.0 27; MIT OR Apache-2.0 4; LGPL-3.0-or-later 10; Apache-2.0 AND LGPL-3.0-or-later AND MIT 1; Apache-2.0 AND LGPL-3.0-or-later 3; CC0-1.0 1; CC-BY-4.0 1; ISC 6; BSD-3-Clause 2; MPL-2.0 12; MIT-0 1; 0BSD 1 |
| editions/standard/package-lock.json | MIT 98; Apache-2.0 23; MIT OR Apache-2.0 4; LGPL-3.0-or-later 10; Apache-2.0 AND LGPL-3.0-or-later AND MIT 1; Apache-2.0 AND LGPL-3.0-or-later 3; CC0-1.0 1; ISC 3; BSD-3-Clause 1; MPL-2.0 12; 0BSD 1 |
| editions/mcp/package-lock.json | MIT 36; Apache-2.0 4 |
 
Counts include optional and platform-specific packages and development tooling, not just the code bundled into the deployed runtime. License expressions are taken from metadata, not independently verified against upstream license files. Examples requiring special attention: sharp/libvips optional packages (LGPL and mixed expressions), lightningcss platform packages (MPL), caniuse-lite (CC-BY), and packages with alternative licenses. No undocumented license fields were observed in these three lockfiles; that does not establish full compliance.
 
Before an authorized distribution: confirm ownership and provenance of original project code; review exact installed and shipped dependency inventory/SBOM for each platform; collect original license texts, copyright/attribution notices and applicable NOTICE files; verify bundled output, source availability, modifications and relinking obligations where required; preserve notices with the distributed materials. Review any separately incorporated source, icons, fonts or documentation as well. npm audit is a vulnerability check, not a license audit. Never infer permission to redistribute proprietary materials from a public repository or from successful CI.
 
For exact dependency versions use the corresponding package-lock.json. No third-party license text is replaced by this notice. This file must accompany the applicable ZNCL-1.1 license and does not resolve the public release gate.

## Runtime versus installation evidence (29 November 2026)

Source archives do not redistribute installed node_modules. The engineering workflow separately collects original notice files and classifies executable Worker bundle contributions using exact build metadata for Standard, Combined and staged Public. This classification never declares legal compliance: an installed package absent from observed bundle bytes may still require notices in another distribution, and external imports, source maps, platform binaries and separately installed MCP dependencies require independent review. The standalone MCP package is installed from its own lock; do not treat a Worker bundle report as MCP coverage. Preserve upstream license texts and notices when distributing any actual dependency code. See documentation/RELEASE_AUDIT.md.

## 04 December 2026 — exact lockfile metadata recheck (E1 source checkpoint)

Re-read the three committed lockfiles at source checkpoint 2cc2a978b16d28f88896758af73e086f6fe666b4. Excluding the root package, the metadata inventories are combined 247 (blob 920a7e05824085e13115598caba2cde26fdb40c3), Standard 157 (211947e0afc76d11dc75e43493c318ec5ac234a8), and MCP 40 (c0ad58e98e14726594610a69106f0147f89fa4c0). Zero missing license metadata fields in each. The license-expression counts matched the 04 December table (combined MIT 178, other counts unchanged); the current table reflects the subsequent MIT OAuth dependency. These are lockfile records, not unique packages across editions or the shipped inventory. E1 adds no dependency, external model, copied source or new service; it uses project-authored deterministic rules and existing interfaces. This inspection is limited to declared metadata and the new E1 implementation, not a full historical source-origin, legal, SBOM, upstream notice or artifact audit. All independent provenance and distribution gates remain open.

## 04.12.2026 — exact third-party evidence

[Origin audit](documentation/IP_ORIGIN_AUDIT_2026-12-04.md): 247/157/40 lock entries (444 overlapping), all declared license/integrity/npm registry resolution. [47203949520](https://github.com/Znect-god/znect-all-plugins/actions/runs/47203949520) source 0771880f: four exact evidence ZIPs and 370/370 original notice files independently rehashed. Combined/Public/Standard bundle review-in-bundle and bundled missing license/notice both zero. Installed review entries 23/23/18/1 across Combined/Public/Standard/MCP (overlaps), including missing top-level notices in tooling, LGPL/MPL/CC-BY obligations; review actual shipped platform/installed binaries and include original notices with any distributed dependency code. Source-only packages do not ship installed dependencies. No legal clearance. Final E8 exact evidence required; retain external terms, ZNCL-1.1 original material only.


## 05 December 2026 — E6 security dependency maintenance
Combined lock only: cross-spawn 7.1.0 -> 7.1.2 (MIT) for GHSA-w3gc-668g-rf8f / CVE-2026-137197. Upstream v7.1.2 package manifest confirms identical dependencies/engines/license; package archive integrity matches the published dependency-update lock record (https://git.versun.me/versun/rea/commit/df38a7b3d8a2000808c5745609b8dad8c2000639). npm ci must verify the exact archive integrity and npm audit plus generated original notices must pass in CI. Independent edition locks have no cross-spawn entries and remain unchanged. No extra dependency or license-expression change; final release gates remain.


## E6 optional OAuth provider dependency
User-approved optional public OAuth integration pins @cloudflare/workers-oauth-provider 1.4.0 (MIT, no runtime dependency entries, upstream https://github.com/cloudflare/workers-oauth-provider/tree/v1.4.0). Archive hash from Cloudflare's own mcp/package-lock.json; npm ci integrity verification and audit/notice generation required. Preserve original LICENSE.txt. OAuth protocol implementation is third-party; Cibridge consent-to-connection and authorization boundary are original project code. Independent editions unchanged. Not release approval.


## 06 December 2026 — current E8 review inventory (not legal clearance)

Exact current and hosted runtime lockfiles: Combined 248 entries (MIT 179; blob 46be5d17752d8de8b5ea8bd2956902a8b7f976c2), Standard 157 (211947e0afc76d11dc75e43493c318ec5ac234a8), MCP 40 (c0ad58e98e14726594610a69106f0147f89fa4c0). 445 overlapping records, zero absent license fields. Counts independently recomputed from all three parsed committed packages maps, excluding their roots; one additional MIT record since E1. Neither package counts nor SPDX metadata prove upstream rights or actual distribution compliance. CI47673457612 retained four edition license evidence archives and source candidates; original archive digests are provider-reported and were not independently rehashed in this session. See current [review docket](documentation/RELEASE_AUDIT.md). License terms and historical grant scopes unchanged.
