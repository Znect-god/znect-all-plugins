# Third-party notices and distribution checklist

Znect's Free Beta License covers only original materials for which the relevant licensor can grant rights. It does not replace third-party licenses or override the rights they grant.

## Dependency inventory

Preliminary inspection of npm lockfiles at source revision 80a21eb30cac31bfdba5420378c36fbd723151bf (26 November 2026) found:

| Package set | Declared license expressions (including development and optional platform dependencies) |
| --- | --- |
| Combined Worker | MIT; MIT OR Apache-2.0; Apache-2.0; LGPL-3.0-or-later; Apache-2.0 AND LGPL-3.0-or-later AND MIT; Apache-2.0 AND LGPL-3.0-or-later; CC0-1.0; CC-BY-4.0; ISC; BSD-3-Clause; MPL-2.0; MIT-0; 0BSD |
| Independent Standard | MIT; MIT OR Apache-2.0; Apache-2.0; LGPL-3.0-or-later; Apache-2.0 AND LGPL-3.0-or-later AND MIT; Apache-2.0 AND LGPL-3.0-or-later; CC0-1.0; MPL-2.0; ISC; BSD-3-Clause; 0BSD |
| Independent MCP | MIT; Apache-2.0 |

The exact versions and dependency graph are in each package-lock.json. In particular, lightningcss and its platform packages report MPL-2.0; optional sharp/libvips platform packages report LGPL-3.0-or-later or combined license expressions. This is lockfile metadata, not verification of the full text or legal obligations of each package. License expressions and package contents can change between versions. No package-level notice collection or complete source provenance audit has been performed by this inspection.

## Before distributing

- Verify the original code and contributions can lawfully be licensed under LICENSE.md; review copied assets, snippets, generated material and externally sourced code.
- Use the exact lockfiles and verify the actual installed package licenses and NOTICE/attribution files. Retain all required texts and notices; assess any applicable source availability, modification, relinking and distribution requirements.
- For a source-only staged distribution, dependencies are not vendored and users install them from their declared sources. Check the actual contents of any bundled Worker, executable, container or binary distribution separately; do not infer compliance solely from npm audit, an SBOM or a license field.
- Do not apply Znect's restrictions to materials separately licensed by third parties. If obligations conflict, resolve them before distribution; do not override third-party rights.
- Keep Znect's license and this notice in every staged source package. This inventory is not a substitute for the applicable full third-party license texts.
- No affiliation or endorsement by CircleCI, Cloudflare, GitHub or any AI provider is implied.

Public beta distribution and release approval remain subject to the project owner's confirmation of rights and completion of the relevant notice review. Hosting and service terms are independent of software licensing.
