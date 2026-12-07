# P4 — exact candidate independent review docket

Date: 2026-12-06. Status: internal evidence prepared; independent sign-off OPEN.
Runtime source: [673f29ede295bf2968da62858fdf4a50fd4b523d](https://github.com/Znect-god/znect-all-plugins/commit/673f29ede295bf2968da62858fdf4a50fd4b523d).
Engineering: [47688270781](https://github.com/Znect-god/znect-all-plugins/actions/runs/47688270781), 4/4 jobs passed. GitHub listing observed 16 nonexpired artifacts. The following SHA-256 values are provider metadata, NOT independent ZIP rehashes.

| Artifact | ID | Bytes | GitHub reported digest |
|---|---:|---:|---|
| znect-ci-bridge-cloudflare-template-candidate | 16004405315 | 727636 | sha256:ca052b53f3f187ded972289ad3d682c2b5f381e229a6acb9682c8bdf670d540b |
| znect-ci-bridge-standard-license-evidence | 16004340630 | 113270 | sha256:92f842e67ff4c0be324045e2048b25735d73964e985c91a75cb149821aa9278b |
| znect-ci-bridge-mcp-license-evidence | 16004301210 | 26111 | sha256:58111e3dee1ea724c417100adf668667d357cea9f5d7d9c500dcf94d17a9e6f5 |
| observed-log-client | 16004281774 | 1026 | sha256:e88d9c5e412f7c68ff7d4e44c9e3c630e11f69b1731f2d2f8c381c57292e4ace |
| znect-ci-bridge-standard-bundle-evidence | 16004187029 | 2405 | sha256:61a71d96e8f7c73103f8902169bf48ab7fbbf607ebd1477acbceb517a2fea999 |
| znect-ci-bridge-public-license-evidence | 16004177341 | 211091 | sha256:0792d42c42317cf80e3db343b049e2963affbfd21f11eaf5be39d772ff62a40a |
| e8-adopted-standard-events | 16004157149 | 830 | sha256:334f35acd4ff7904d1013e2bf2d733e5c5a8d6d3452325e4026bfcb10ed26566 |
| znect-ci-bridge-public-candidate | 16004122616 | 731333 | sha256:27104d035005af58d13878c6461b0b4d089a1209a86b4d71d87d786ceb4834a5 |
| znect-ci-bridge-combined-template-candidate | 16003891905 | 628024 | sha256:df39fdd1ec2471826fcdb7345c50240e43476d704c0388052771af69430cfe9b |
| znect-ci-bridge-combined-bundle-evidence | 16003888395 | 6322 | sha256:fe4efee81463bbe007de36cd310a7e885c11e239d65dc10c18e345e7e11a14f9 |
| znect-ci-bridge-combined-license-evidence | 16003784047 | 204402 | sha256:6e50261453c7045b3e48a46c80e0b8df025ae8297650097046c8503de2c5ba0b |
| znect-ci-bridge-standard-sbom | 16003752872 | 16337 | sha256:a4fafcf3c1f5b3081f2d463709b8e17fed2872ab2bdb42645cada5c939ecf2fa |
| streamguard-integrated | 16003633248 | 1733 | sha256:43ae8fe4740cd0d4a46b8da78b42b3778ecdfe2aaced72a7da8a73640d5d4566 |
| znect-ci-bridge-source-candidate | 16003577755 | 1784030 | sha256:10f36bf6bd63ddacb923124807e3b64c16324ec6f1d2992294af9a5f7bca4212 |
| znect-ci-bridge-mcp-sbom | 16003249411 | 3575 | sha256:3ae05258368feb3f29e00aeaf8ffd399ba3178a99ae6c99e4bb89e9ea9a48fa4 |
| e8-adopted-combined-events | 16003123680 | 831 | sha256:cc28ba893c971fc1fc3966c4bd63a25c3748511c4aa515faa874f0224fd187f5 |

## Required reviewer work

- Download exact authorized archives independently and hash locally against recorded digests; inspect shipped and installed inventories separately. Check upstream notices and actual LGPL/MPL/CC-BY/Apache obligations, source and asset provenance, rights to license, name/hosting conditions. Confirm origin of exact technology blobs, do not treat an algorithm or license label as evidence of novelty or title.
- Review product ZNCL-1.1 versus separate immutable technology ZTAL-1.0 grant; no expansion through later revision without explicit updated catalog. See exact current comparison below.
- Independent security assessment of scoped authorization, Web/MCP separation, OAuth/PKCE, token lifecycle and storage, provider egress, concurrency, error redaction, quota, cancellation, relay boundary and rollback. Shared-repair intake needs separate isolated TLS host and trusted reviewer; do not test against live Core memory or open external enrollment.
- Record reviewer identity/qualification, exact source/artifacts, method, scoped findings, severities, remediation and retest evidence. Do not equate internal tests with independent sign-off. Private signed sender/scheduler and attributable CPU/memory require separately eligible runtime and scoped evidence. Physical Android and external client remain separate P3 gates.

## 06.12.2026 — P3 actual current shipping log client PASS; P4 exact reviewer docket

P3 current runtime 673f29ede295bf2968da62858fdf4a50fd4b523d, shipping observed-log-client blob f222403c033e351a66a422fcf80079e783d8db0f. First protected [CI47697359802](https://github.com/Znect-god/znect-all-plugins/actions/runs/47697359802), job146233278586, request c73999c0862d489ed35f3d046156c5ef41ec7683, operator34214e5ec44456c66a5629e54640fe36693db3e8 failed native initialization (P3_LOG referenced P2_CORE before const initialization); actual cloud step skipped, no session. Corrected order only, retired first request. Operator369abf4a201b07582f27aecc669d260ec781e9f7 blob19b72f46bcd727b56d4610fae3645142688037a8, fresh request a534b7f2476fb7d21b105946d2f4b5813cb8b4b4, [CI47697429988](https://github.com/Znect-god/znect-all-plugins/actions/runs/47697429988) job146233506591 terminal SUCCESS. New 10/10 P3 fixtures and existing P2 10/10 + historical self-tests PASS. Live 11/11 scoped checks; exact existing Core job/workflow identity, step102 execution0 stdout, 1240 normalized UTF16 units/1240 bytes/8 lines, three 512-unit CLI pages, exact full observed reference byte equality and prior P2 snapshot b8e3f15a8389d398b144d215e55a28394f2d73be8262561dfdab8668ca8d8b4b, SHA256 478395eda7eaec6f0c9515e734705520f4a166caab21005c89426b12a69eb24c, aggregate3774 source bytes, CLI elapsed1459ms. Actual shipping CLI separate Node subprocess, temporary private0600 file verified and removed, wrong-mode denied without output, temporary session revoked/cleanup confirmed. No raw content emitted, no independent provider full-log proof, large-log throughput, external ChatGPT/Work or Android test. P3 hosted current observed log subgate PASS, other P3 remains OPEN.

P4 internal evidence refresh: exact engineering run47688270781, all4 SUCCESS, current GitHub artifact listing 16/16 nonexpired with digests, no binary download or independent ZIP rehash. Exact candidate lock counts Combined248/Standard157/MCP40 (445 overlapping lock entries, zero missing license metadata). Lock blobs46be5d17752d8de8b5ea8bd2956902a8b7f976c2/211947e0afc76d11dc75e43493c318ec5ac234a8/c0ad58e98e14726594610a69106f0147f89fa4c0. Existing product ZNCL-1.1 blob2992ec328f662d5007d646b40f5848704ec56256; separate ZTAL-1.0 blob20008f71a41b4817aa51fc2361745019d1b182de; catalog472b75f5718b188b2f4ef27576b0bbfacd882a4b. Verified complete historical Git tree c83bd9c4937bfa68ecfc02f0bcd4308cb269628a: 51/51 listed source references match exact blobs, 13 commercial-grant entries, TECH-014 no commercial grant. All14 current guides exist. Current candidate tree comparison: 43/51 source references unchanged, 8 changed (TECH-001 registry.ts/providers/circleci.ts/circleci-v3.ts; TECH-002 public-sessions.ts/public-oauth.ts; TECH-007 native-artifact.ts; TECH-008 events.ts; TECH-010 github-actions-mcp.ts). Earlier immutable grants remain valid under their terms, later revisions not automatically granted; flag for separate original-material review and explicit catalog update if approved, do not broaden license or claim originality/patent/legal title. Exact current reviewer materials: see P4_REVIEW_DOCKET.md. Independent legal/security review still OPEN; no new signed reviewer or qualification inferred. Current private relay runtime eligibility and attributable cloud metrics unestablished. No new CircleCI build, no production deployment or branch, product runtime/lock/license/catalog unchanged. Next eligible P3 independent client/device and P4 independent reviewer/private/metrics, P5 exact final central gate. P2 hosted intake blocked; do not claim overall P3/P4/P5 or release PASS.


## 07.12.2026 — P4 actual downloaded archive integrity PASS (internal)

Reused exact engineering run [47688270781](https://github.com/Znect-god/znect-all-plugins/actions/runs/47688270781); no new build. Downloaded all 16 original GitHub artifact ZIPs via authorized read, locally calculated SHA-256 against every previously pinned digest in P4_REVIEW_DOCKET.md: 16/16 matched, CRC and path/duplicate checks PASS. Three nested tar.gz digests matched outer manifests; tar member type/path/uniqueness checked without extraction. Source 285 files, all 284 manifest entries matched exact inventory; Public 112 files, all 111 entries matched. Combined template 108 and unified Cloudflare template 151 files have no inner manifest (whole tar digest verified). Five root legal/catalog/support files identical in all four packages (20/20 comparisons). Both shipping clients exact Git blob identity in five package locations each: observed f222403c033e351a66a422fcf80079e783d8db0f; artifact d5705e97060a34be44975dff537ae8c79873dcd5. No archive executables run.

Actual original notice file SHA-256 and size, exact inventory path set, installed version/license versus respective packaged locks, count reconciliation: Combined 160 installed / 248 locked, 146 notices; Public 160/248, 146 notices; MCP 14/40, 13 notices; Standard 78/157, 67 notices. Total 372 notice file instances (overlap included), 412 installed rows across editions. Standard/MCP SBOM path/version multisets match all 78+14=92 installed records. Initial audit script assumed a root package-lock in unified source; corrected to use exact Combined/Public template locks, then entire check reran PASS. Bundle evidence reports 4 Combined / 5 Public / 0 Standard positively observed bundled packages, no missing notices in those reported bundle sets. Bundle evidence ZIPs contain metadata and checksum declarations, not executable JS; actual bundle JS rehash and independent import verification NOT RUN. Review flags remain 23 Combined + 23 Public + 18 Standard + 1 MCP (overlap; not 65 unique findings), including absent top-level notice and specific obligations outside observed bundle. This is actual local package integrity evidence, not independent legal clearance, source authenticity, security sign-off or approval of commercial grants. Existing license/catalog unchanged.

P4 archive/manifest/notice integrity subgate PASS. Independent qualified legal/security review, private signed relay on eligible current runtime, attributable metrics remain OPEN. P2 dedicated hosted intake and P3 real client/device, full-provider log and large transfer evidence remain open; P5 final exact central acceptance not run. No new CircleCI, new branch, deployment, runtime or stable 1.0 change. Next eligible independent acceptance only; do not replay already accepted trials or generate paid builds merely to create large files.


## 07.12.2026 — P4 independent local package verifier and review-flag triage (internal)

Reconfirmed all 16 downloaded ZIP SHA256 and CRC; source package source_sha=673f29ede295bf2968da62858fdf4a50fd4b523d. Actual Node22.16.0 verifier used an extracted original source archive: verify-product.mjs Git blob51315eb926b7e86d1d0d9c88f20019feaec82dc0 and stage-technology-docs.mjs b6396d53608aa48fbb481c3f2aa090777c921abc matched immutable Git source. Native verifier PASS: 284 files and 14 technology records, authenticity_verified=false/live_verified=false. Seven local controls (one unmodified positive and six negative copies): changed README byte, missing file, unexpected file, symlink, duplicate manifest path and incorrect expected source SHA all rejected; no original artifact modification. This is an integrity test, not a signature/authenticity check.

Actual downloaded inventories Combined/Public/Standard/MCP: 281 absent entries across the four inventories, all flagged optional; zero absent nonoptional entries. Of 65 review flag instances, deduplication by package name + exact installed version + declared license + reason yields 24 distinct flags across 22 package-version pairs (17 no top-level notice, 7 specific obligations). Six distinct flags occur in at least one non-dev installed entry; remaining 18 dev-only in these inventories, not necessarily absent from every future build. None of the three supplied bundle reports marks a review item with positive bundled bytes; their recorded external imports are node:async_hooks, node:crypto, node:zlib and cloudflare:workers (edition dependent), and other_positive_inputs empty. This is metadata observation, not an independent executable-module or legal review. The standalone MCP install is not covered by the Worker bundle reports.

| Exact package version | Declared license | Reason | Non-dev present in evidence |
|---|---|---|---|
| @cfworker/json-schema 4.1.6 | MIT | no top-level notice | yes |
| @cloudflare/kv-asset-handler 0.5.0 | MIT OR Apache-2.0 | no top-level notice | no |
| @cloudflare/unenv-preset 2.16.2 | MIT OR Apache-2.0 | no top-level notice | no |
| @cloudflare/workerd-linux-64 1.20261110.1 | Apache-2.0 | no top-level notice | no |
| @cloudflare/workers-types 5.20261110.1 | MIT OR Apache-2.0 | no top-level notice | no |
| @esbuild/linux-x64 0.25.12 | MIT | no top-level notice | no |
| @esbuild/linux-x64 0.28.2 | MIT | no top-level notice | no |
| @img/sharp-libvips-linux-x64 1.3.4 | LGPL-3.0-or-later | no top-level notice; specific obligation | no |
| @img/sharp-libvips-linuxmusl-x64 1.3.4 | LGPL-3.0-or-later | no top-level notice; specific obligation | no |
| @img/sharp-wasm32 0.35.5 | Apache-2.0 AND LGPL-3.0-or-later AND MIT | specific obligation | no |
| @napi-rs/wasm-runtime 1.2.6 | MIT | no top-level notice | yes |
| @rolldown/binding-linux-x64-gnu 1.2.19 | MIT | no top-level notice | no |
| @rolldown/binding-linux-x64-gnu 1.3.2 | MIT | no top-level notice | yes |
| @rolldown/binding-linux-x64-musl 1.2.19 | MIT | no top-level notice | no |
| @rolldown/binding-linux-x64-musl 1.3.2 | MIT | no top-level notice | yes |
| caniuse-lite 1.0.30001826 | CC-BY-4.0 | specific obligation | yes |
| lightningcss 1.33.0 | MPL-2.0 | specific obligation | yes |
| lightningcss-linux-x64-gnu 1.33.0 | MPL-2.0 | specific obligation | no |
| lightningcss-linux-x64-musl 1.33.0 | MPL-2.0 | specific obligation | no |
| miniflare 5.20261110.0-beta | MIT | no top-level notice | no |
| workerd 1.20261110.1 | Apache-2.0 | no top-level notice | no |
| wrangler 4.160.0 | MIT OR Apache-2.0 | no top-level notice | no |

Reviewer priority: exact upstream license/notice provenance for six non-dev flags, then actual dev/binary redistribution scope and LGPL/MPL/CC-BY/Apache obligations. Missing top-level notice is an evidence gap, not proof of unlawful distribution. Do not copy generic license text as proof of upstream compliance, change dependency versions or expand ZTAL grants solely to clear flags. No new runtime or dependency change; no new CI or deployment. P4 internal package verifier and flag reconciliation PASS; independent reviewer, actual executable-bundle rehash, private relay and attributable metrics remain OPEN. P2 dedicated intake/P3 external client/device and full-provider/multi-GB evidence/P5 final central/admin gates unchanged. AI Core previous archive checkpoint atomically written as MEM-645, commit d51b4e3e5e8d8521f1514bcc523957f2286df7a9; both group and index read back with same ID.


## 07.12.2026 — P4 latest accepted candidate archive bytes verified; P2 hosted isolation still blocked

Latest engineering CI [47719859202](https://github.com/Znect-god/znect-all-plugins/actions/runs/47719859202), exact source c968be5bf32eab363ff47732b3cb9f57821a31d3, terminal 4/4 PASS. Central frozen source 2a7faad6fd6664f060014f89231689652620d880 accepted via 2.0-only CI47722019085. Current operator/docs checkpoint d233f7b7. Downloaded all 16 exact engineering archives via authorized GitHub read into local analysis container. Independently computed SHA256 of each original ZIP byte sequence; 16/16 matches provider digest, CRC, unique safe paths, no symlinks, bounded archive contents. Three nested tar.gz SHA256 matches outer manifests; safe regular file/directory entries, no extraction or archive code execution. Source 285 files / 284 manifest hashes; Public 112 / 111; Combined template 108 and unified Cloudflare template 151 files (whole tar digest verified, no inner manifest). Five root legal/catalog/support files identical in all four packages (20/20). Both client Git blobs verified identical across five package locations each: observed-log f222403c033e351a66a422fcf80079e783d8db0f, artifact d5705e97060a34be44975dff537ae8c79873dcd5. Actual lock/install versions and license metadata agree across inventories, all original notice file hashes/sizes and exact notice path sets checked: Combined 160 installed/248 locked/146 notices, Public 160/248/146, Standard 78/157/67, MCP 14/40/13. Total 412 installed rows and 372 notice instances including overlap; 92 Standard/MCP SBOM path/version records match. Review flags 23+23+18+1 (overlap, NOT unique legal violations); independent rights clearance false. Actual executable bundle JS not in bundle-evidence archives, no claim of independent executable rehash. No new builds or deployment.

| Artifact | ID | Bytes | Locally matched SHA256 |
|---|---:|---:|---|
| e8-adopted-combined-events | 16017600335 | 831 | sha256:45acf3582704713b3caf79eadb8ae3347e65d82582225d92672d299e7cb44ea9 |
| znect-ci-bridge-standard-license-evidence | 16017525562 | 113270 | sha256:028c982e3566a6cb88ec6ff6986f6f430e8c563625fef92a0fda240f950c85fe |
| e8-adopted-standard-events | 16017490942 | 830 | sha256:e3aa9b0b794fc5502f57c0df554ab5537a7b7f02c327fddb81c0f8930ca7d7c5 |
| znect-ci-bridge-standard-sbom | 16017440628 | 16337 | sha256:733835b3217c0c39ee9e5b708083f0f6dfc5219aa288ac624083872adeef5538 |
| observed-log-client | 16017312086 | 1026 | sha256:71792107bfc51e811134e3287e711a7bde9a68462c881b6a1bf11f5df5865f93 |
| znect-ci-bridge-source-candidate | 16017257501 | 1811626 | sha256:b6ef4fe1bc2c80fb1d517ee2ae04a0a9d3253906b23c763e22739d12e80f170f |
| znect-ci-bridge-combined-license-evidence | 16017161901 | 204402 | sha256:ce1ed9d966b3a2d50d960ae98fe186cf1cf27fef490d57e49b45d8e85c238253 |
| znect-ci-bridge-combined-template-candidate | 16017157781 | 628308 | sha256:d21f75f7887942a4d67962f38fda764bc7c2bc7c940fb8aee5f55f7a18d5d0c9 |
| znect-ci-bridge-standard-bundle-evidence | 16016992691 | 2410 | sha256:ba33c8dd874c0a30e456ff3b378756e99a1d8e525139cc0521f752d6aaa24223 |
| znect-ci-bridge-cloudflare-template-candidate | 16016873678 | 728592 | sha256:bbf12c1ac987917bc1af8951adcb0eb32ce6e2e3b63ad5e750fef5f65e757fa9 |
| znect-ci-bridge-public-license-evidence | 16016842836 | 211090 | sha256:e1c00665c5a7610f4fe61b247a539c1db73d0ef127fe8d75714b73786b432c91 |
| znect-ci-bridge-combined-bundle-evidence | 16016734264 | 6326 | sha256:6420c9ca72b545f105fb37a43e46b77338d712d201b606ea8c2ef6372ec90021 |
| streamguard-integrated | 16016718287 | 1734 | sha256:33ff42158f1d11ec75ada8c979a92d4cce6d26a17052485227c8a089af799813 |
| znect-ci-bridge-public-candidate | 16016593910 | 731624 | sha256:c24311563f6a6722f1d609b5937439a36c4c85a3042ac756887c107a44bea546 |
| znect-ci-bridge-mcp-sbom | 16015959477 | 3574 | sha256:5006c7899378bb98e51046816112fcab61a6059b69fb11d22699e604871a4978 |
| znect-ci-bridge-mcp-license-evidence | 16015759935 | 26111 | sha256:6a0c6d402a805b29e19d67550bafde8acfe31cfd6017e93b47463ad35f449436 |

Catalog blob 472b75f5718b188b2f4ef27576b0bbfacd882a4b unchanged: exact historical source_snapshot c83bd9c4937bfa68ecfc02f0bcd4308cb269628a matches all 51/51 source references. Current 41/51 match; 10 reference deltas, nine unique files (TECH-001 registry.ts/providers/circleci.ts/circleci-v3.ts; TECH-002 public-sessions.ts/public-oauth.ts; TECH-006 security.ts; TECH-007 native-artifact.ts/security.ts; TECH-008 events.ts; TECH-010 github-actions-mcp.ts). All14 registered guide paths exist, additional TECH-015 guide exists but no automatic commercial grant. Retain historical immutable grants; no automatic expansion to later code, no legal/title/originality assertion. Independent human legal/security review and actual private relay/attributable cloud resource evidence remain OPEN.

P2 checked current Core work/0.1.0-memory-api HEAD 9c709c236c2ced5882c9fe7ddbe863f847ae9cbc; existing runtime/SHARED_REPAIR_INTAKE.md requires separate isolated HTTPS host, independent TLS edge and reviewer, no outbound route or Core/GitHub credentials in receiver, no public enrollment. Previously accepted Core346/346 and local TLS/SQLite quarantine evidence not repeated. No authorized eligible hosted endpoint established; keep intake disabled, don't expose loopback Core API or substitute public Bridge Worker. Deployment discovery found optional third-party hosting plugins but no verified existing eligible host or cost/isolation guarantee; no installation/provisioning. P3 physical Android/external clients/full provider log/multi-GB still OPEN. Next: use eligible current 2.0 staging read-only attributable metrics if possible; independent host/reviewer/device acceptance remains blocked on external access. Central acceptance subgate remains PASS; no release claim. No new branches or CircleCI spend.


## 07.12.2026 — six-priority flag dependency reachability and provenance triage (internal)

Exact current Combined lock blob 46be5d17752d8de8b5ea8bd2956902a8b7f976c2, Standard 211947e0afc76d11dc75e43493c318ec5ac234a8, MCP c0ad58e98e14726594610a69106f0147f89fa4c0. Read lock packages and performed a metadata-only graph walk resolving dependencies to nearest installed lock path; peers resolved from enclosing scope. Three controls passed: nested Vite rolldown resolves to its own nested path, agents' Vite peer resolves to root node_modules/vite, unknown package resolves to null. No root devDependency edges. Required graph follows dependencies and nonoptional peers; inclusive graph additionally follows optional dependencies/peers. 85 required / 172 inclusive nodes including root. No semver resolution validation, npm execution, binary import/redistribution proof or independent legal signoff.

| Priority package | Observed path from Combined root | Interpretation |
|---|---|---|
| @cfworker/json-schema 4.1.6 MIT | agents -> @cfworker/json-schema | Required dependency; highest priority missing original notice |
| caniuse-lite 1.0.30001826 CC-BY-4.0 | agents -> @babel/plugin-proposal-decorators -> @babel/core (peer) -> @babel/helper-compilation-targets -> browserslist -> caniuse-lite | Required metadata path; retain attribution and applicable notice/source information for redistribution |
| @napi-rs/wasm-runtime 1.2.6 MIT | agents -> @rolldown/plugin-babel -> rolldown (peer) -> optional @rolldown/binding-wasm32-wasi -> runtime | Optional architecture path; establish actual redistribution, missing original notice |
| @rolldown/binding-linux-x64-gnu 1.3.2 MIT | agents -> @rolldown/plugin-babel -> rolldown (peer) -> optional binding | Optional platform binary; exact binary notice/provenance needed if redistributed |
| @rolldown/binding-linux-x64-musl 1.3.2 MIT | same optional binding path | Separate platform binary; same evidence requirement |
| lightningcss 1.33.0 MPL-2.0 | agents -> optional Vite peer -> lightningcss | Optional peer path; assess covered source availability and notices if distributing covered executable code |

All six exact root lock entries declare the indicated licenses and SHA512 integrity metadata. Standard has dev-only wasm runtime and lightningcss and distinct dev binding 1.2.19; no exact six non-dev flags in MCP lock. Lock metadata is not actual tarball integrity or proof of inclusion/exclusion from published bundles. Upstream discovery: cfworker exact release https://github.com/cfworker/cfworker/releases ; napi-rs versions https://www.npmjs.com/package/@napi-rs/wasm-runtime?activeTab=versions ; rolldown https://www.npmjs.com/package/@rolldown/binding-linux-x64-gnu ; caniuse-lite exact version listing https://www.npmjs.com/package/caniuse-lite?activeTab=versions and upstream license https://github.com/browserslist/caniuse-lite/blob/main/LICENSE ; lightningcss https://www.npmjs.com/package/lightningcss . Exact six registry version JSON endpoints were inaccessible in this session; no downloaded tarball/notice rehash or exact upstream commit provenance claim. Prioritization does not clear flags or alter license/catalog/lock/source. Independent legal/security review remains BLOCKED.

Historical route schema inspection CI47556925814 job145789218084 actual fixtures12/12 passed, live schema returned graphql_rejected, not HTTP403 or proof that fields do not exist. Current scripts staging-metrics-audit/schema already exist; their historical fixed window/grant must not be replayed. Official Cloudflare docs confirm aggregate CPU and memory percentiles, not route attribution. Current Analytics Read authority unavailable, no new query or logging. P4 measurement OPEN.


## 07.12.2026 — six exact upstream npm archive evidence PASS (internal)

Operator-only audit 176c9e799688cb9e9b99f219c9c0a5bcd3e72d0a, actual [CI47725047731](https://github.com/Znect-god/znect-all-plugins/actions/runs/47725047731) job146321248670 SUCCESS, 9/9 fixture controls, exact locked versions and SHA512 for all six registry tarballs, total18,755,112 bytes, no installation/execution. Actual original archive contents: @cfworker/json-schema4.1.6 (85 members), @napi-rs/wasm-runtime1.2.6 (9), @rolldown/binding-linux-x64-gnu1.3.2 (3), @rolldown/binding-linux-x64-musl1.3.2 (3) — zero separately named notices under inspected name pattern. caniuse-lite1.0.30001826 package/LICENSE18651 bytes SHA256 fd3a263fe19ed8faa9068b43abaebafc02c77897b0c6fc09abc04bb592e5f16e; lightningcss1.33.0 package/LICENSE15648 bytes SHA256 5eba353fe5076ac3432177f8ab1cf75e3afcd0584251e37c3bfead5f447d040e. Downloaded evidence ZIP16019685094, SHA256 fe83348fd220a03c61eaf57bde2c806a918c4fed2727d83b1bd2652848302946 independently matched, CRC and both notice hashes matched; receipt complete=true legal_clearance=false. Supersedes prior unavailable registry archive check, not qualified legal clearance or proof of redistribution obligations satisfied. Missing exact notices remain review findings; do not invent copyright lines or change licensing. No product runtime/lock/license change.
