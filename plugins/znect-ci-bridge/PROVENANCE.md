# ZNECT-IP-0001 — CIBridge provenance

Recorded 26 November 2026 in the [Znect IP registry](https://github.com/Znect-god/znect-all-plugins/blob/aef27df2096ec74c79dc48b598a08b8161bc6c2e/documentation/intellectual-property/README.md).

- Source: [immutable project snapshot](https://github.com/Znect-god/znect-all-plugins/tree/1048fee6629a564a434d35a4caa1d87b437f7802/plugins/znect-ci-bridge)
- License approval: [PR #25](https://github.com/Znect-god/znect-all-plugins/pull/25), merged into ci-bridge.
- Merge commit: [1048fee6629a564a434d35a4caa1d87b437f7802](https://github.com/Znect-god/znect-all-plugins/commit/1048fee6629a564a434d35a4caa1d87b437f7802)
- Committer timestamp reported by GitHub: 2026-11-26 19:40:17 UTC; GitHub reported signature verification true for this merge commit.
- Git tree SHA-1: `456bc4808d0254a91eebc63a88ec806fd8d27e7e`
- LICENSE.md Git blob SHA-1: `4955eaf12c894f3cf930fe44a1ccccd82bec3486`
- THIRD_PARTY_NOTICES.md Git blob SHA-1: `577a0c84b66bd7b640cc2a884313a755a83b69e3`
- plugin.json Git blob SHA-1: `3836425639bc29c1890728864ae2a1635f2c1908`

Machine-readable record: [IP_RECORD.json](IP_RECORD.json). These are Git object IDs, not SHA-256 file digests or independent trusted timestamps.

Verification from a clone: fetch the ci-bridge branch, run `git show --format=fuller 1048fee6629a564a434d35a4caa1d87b437f7802`, `git rev-parse 1048fee6629a564a434d35a4caa1d87b437f7802^{tree}`, and `git rev-parse 1048fee6629a564a434d35a4caa1d87b437f7802:plugins/znect-ci-bridge/LICENSE.md`. To produce a portable digest, run `git show 1048fee6629a564a434d35a4caa1d87b437f7802:plugins/znect-ci-bridge/LICENSE.md | sha256sum`; record the resulting digest separately with the corresponding bytes and a trusted timestamp if available. GitHub verification of a merge does not establish legal identity or authorship of every contribution.

## Remaining checks

Confirm legal rights-holder identity, human contribution provenance, applicable third-party obligations, and package inclusion of the license and notices; preserve original archives and independent backups. Obtain an independent trusted timestamp if required. The source is an engineering candidate, not an accepted final public release. No official copyright or trademark registration is claimed.

## Naming correction
The immutable source and license blob IDs above refer to the approved historical snapshot. The spelling in the working license has been corrected from Cibridge to CIBridge only; no new grant or change to approved non-commercial terms. The alternative Free Beta License from PR #26 is not approved and must not be used. This record is not a legal registration.

## 30 November 2026 — license change

Maintainer approved Znect Non-Commercial License 1.0 (ZNCL-1.0) for current original CI Bridge materials, including its public Znect AI template. It grants non-commercial redistribution and public hosting subject to attribution, notices and the permanent support link. The preceding ZBL-1.0 file remains at [immutable revision](https://github.com/Znect-god/znect-all-plugins/blob/81257d98c407b70eeaff9fbdab76874b54639da0/plugins/znect-ci-bridge/LICENSE.md). Historical evidence above is unchanged; earlier grants are not retroactively altered. Legal ownership, rights to contributions and actual distributed dependency notices still need verification.

## 30.11.2026 — ZNCL-1.1 derivative identity checkpoint

Maintainer approved section 3.1 of [ZNCL-1.1](LICENSE.md). Minor cosmetic forks must be identified as unofficial modifications; new standalone product identity requires documented, demonstrable substantial improvements under section 3.1. Original attribution and support remain mandatory. Non-commercial redistribution of minor changes remains permitted. ZNCL-1.0 remains at immutable revision a94ea3e2d4554bdffe5a14f5f7711e0bd5c1f36e; grants are not retroactively changed. Previous [engineering CI 46407731383](https://github.com/Znect-god/znect-all-plugins/actions/runs/46407731383) passed 3/4 jobs; unified candidate failed because check-cloudflare-template.mjs expected 18 root entries instead of 19 including SUPPORT.md. The checker now requires that file without weakening the exact inventory gate. New exact-revision CI and legal/third-party acceptance remain pending; no deployment or stable release is claimed.

## 04.12.2026 — technical origin and anti-rebranding audit

[Internal audit](documentation/IP_ORIGIN_AUDIT_2026-12-04.md) pins 9df94ebe2a8361bea3ffc2dc3fdae9d027e9bf08; incremental 11-path E1 delta through 2cc2a978 separately screened. 263 base files, 2060 Git history entries, first source 888d5dcf (239 added lines), zero exact whole-file match against 151 official CircleCI MCP blobs, 187 literal-token and 88 normalized comparisons without substantial matches. No evidence of wholesale copying; pre-Git archive and legal chain of title remain unverified. Acknowledge external SDK/API/CLI schema and asset references. Independent rights/compliance/hosting and expanded E8 remain open. No runtime or license change.

## 05.12.2026 — technology attribution register ZNECT-IP-0001-A

At owner request, [LICENSE.md](LICENSE.md) now includes Appendix A: 14 evidence-linked records (11 implemented project mechanisms, two research candidates and one rejected research family) pinned to 42f3774382630e7f44a8d3f4e4c54b38bfd27975. License appendix commit 5f0c78f768cebf4e7990bbb98c95a379af6953d4, blob 3cff0b4bb1ec2858375773a248cfa4c3f7c2f0b8. Existing ZNCL-1.1 terms compared unchanged; the appendix documents original project implementation and limits, not a patent, new legal restriction or worldwide novelty finding. [IP_RECORD.json](IP_RECORD.json) contains the matching machine-readable index. Future technology records and status changes must be maintained during engineering work, with actual source, revision, contributor provenance, tests, external component attribution and confidentiality assessment. No new undisclosed invention details or secrets published. Independent title, patent/prior-art and rights clearance remain open.

## 05.12.2026 — verified distributions and source-locator correction

Engineering [47527812389](https://github.com/Znect-god/znect-all-plugins/actions/runs/47527812389) succeeded 4/4 for 54ed583da458c1e415370c318f8058c0ba4fb6bf. Downloaded four actual distribution ZIPs and four third-party notice evidence ZIPs; verified all eight published SHA-256 digests, all applicable inner checksum manifests and 372/372 original notice files, and six identical packaged license copies with the 14-record index. [Audit receipt](research/e8/distribution-rights-audit-20261205.json) at 17cc936233366445d4b86e845c649a762a2d71f2. All 20 previously well-formed explicit source blob locators matched the immutable source snapshot; one malformed 39-character locator for src/events.ts was discovered and corrected to the actual Git blob a1f263d68b67c2a05815e8f16ab5a473f75ff0ce. The original source and evidence never changed. Corrected license 735889d96505294275adbd9fa9ae67097097cfe0, blob ac7bfd4329a395693c2f5120d2296e6dbea29946; index dcd884f2f9180b06c24171b84bee7930f32f9ae3. New verifier checks explicit source locator format, regression 980708854223588ab5efdf1c4b18fa13ed47e894; exact new engineering run [47554327450](https://github.com/Znect-god/znect-all-plugins/actions/runs/47554327450). Old license grant text, technical status and prior grants unchanged. This is a technical integrity and source-locator check, not independent legal review or final distribution clearance.

## 05.12.2026 — separate technology register and prospective terms

Historical register and product license at immutable 90f33bb927d6a849b3054ce71b4b9ccf7d3d3797 preserved. Current register now in TECHNOLOGY_LICENSE.md; see [incremental technical audit](documentation/IP_TECHNOLOGY_AUDIT_2026-12-05.md). Existing ZTAL-1.0 permissions unchanged; new ZTAL-1.1 conditions prospective and require explicit catalog entries. Product terms unchanged. Independent rights/title and new CI/package acceptance open. Public comments https://github.com/Znect-god/znect-all-plugins/issues/41.

## 05.12.2026 — supplementary technology rights and distribution audit

Exact source 85bae95bdd13aa823f2c9e98e8a9d6f141bb148e, [engineering 47561604878](https://github.com/Znect-god/znect-all-plugins/actions/runs/47561604878) terminal 4/4 SUCCESS. 776 Vitest, 92 relay, 110 controller, 48 parser/technology, 5 additional Node; immutable source controls pass. Actual 8 ZIPs independently downloaded/rehashed, 3 outer tar checksums, 356 inner entries, 6 identical licensing sets, 84/84 guides, 372/372 notice occurrences. Catalog-to-package 164 exact source occurrences and 2 intentional events.ts staging transformations, 7 research/operator paths absent. [Machine receipt](research/e8/technology-licensing-final-audit-20261205.json). [Prior-art and rights report](documentation/IP_PRIOR_ART_AND_RIGHTS_AUDIT_2026-12-05.md): targeted public search across all 14 records, selected claim screening, fresh 25 source comparisons, max 17 literal/23 normalized, no review-threshold match. Known mechanisms predate project; original implementation attribution retained, no universal novelty/patent/FTO or title assertion. Exact-revision technical package/licensing integrity PASS. Independent qualified legal/rights, pre-Git human provenance, patent family/claim review and 75% method enforceability remain OPEN. Existing licenses/grants unchanged; no current ZTAL-1.1 source entries. Owner requested audit before further E9 development; hold new E9 implementation pending owner decision on unresolved external gates. No runtime/deployment/provider dispatch/new branch or paid infrastructure. Do not rerun equivalent builds solely for the record.

## 05.12.2026 — public naming of existing technologies

Owner delegated selection of public names for the 13 granted records. Names in permanent ID order 001–013: Znect Nexus; Znect Sentinel; Znect ConfigVault; Znect CausaTrace; Znect DeltaTrace; Znect StreamGuard; Znect ArtifactGate; Znect EventSeal; Znect RelaySeal; Znect ActionLens; Znect Pulse; Znect Chronos; Znect Sieve. 012–013 remain research within Adaptive Core; 014 rejected archive remains unnamed. Added public_name metadata to catalog and provenance register; guide headings and index explain purpose/benefit; license section 9 identifies names without modifying original grant terms, original source paths or blobs. Historical naming and grant evidence retained at 1f76729314241691b8c02ff737dd7bcf582e5228. Names are project designations, not trademark registration, legal-title certification or novelty assertions; preliminary exact-phrase web screen inconclusive and formal trademark clearance remains open. No runtime, deployment or E9 progression.
