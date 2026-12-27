# CI Bridge 3.0 — local shared-browser compatibility presentation

**Scope: synthetic, isolated, human-operated presentation.** This is a standalone preview, not part of the current authenticated Bridge runtime, and not a new browser, integration, provider client, or ChatGPT tool. Never deploy it as an access endpoint or use it to retrieve real reports. The existing connection panel combines live peer/access-mode behavior; this preview intentionally does not change it.

## Use

Open `index.html` locally with a normal available web browser. It is fully self-contained (HTML/CSS/JS), with no external resources, network requests, runtime service or storage required. All values are fixed synthetic fixtures; do not enter or attach real project details, logs or credentials. Toggle RU/EN, theme and scenario with keyboard or pointer. The real "open local workspace" action remains disabled for every fixture.

The card describes Znect Browser as an optional shared Znect Build module. Its absence must not change ordinary CI Bridge operation. The local preview does not demonstrate availability of the Browser, an actual official ChatGPT tool, a provider connection, or receipt of a CI report. The code and tests are owned by this 3.0 branch candidate and need no files or build step from another branch.

## Local verification

- `node --test preview.test.mjs` — local, offline Node builtin tests; RED baseline failed 6/6 because the feature did not exist; final Node v24.24.0 GREEN 6/6. Static HTML checks and actual pure presentation model are tested. No claim of baseline suite or runtime acceptance.
- `python3 preview.browser.test.py` — optional local DOM/browser test when Python Playwright and an existing sandbox-compatible Chromium already exist; uses `CHROMIUM` if explicitly set to an existing local Chromium executable. It sets a synthetic page and offline context, rejects requests, tests language, disabled action, keyboard, theme and responsive layout. Do not download a browser or disable its sandbox to make a test pass. The available host's Chromium wrapper failed with missing executable (exit 127) before any test; actual Playwright browser files absent. Browser tests NOT RUN; Python test syntax checked. Physical desktop/Android/TalkBack and live integration NOT RUN.
- No provider, CI, build server, data route, account, secret, deployment, license or access changes. Actual W3 and external ChatGPT capability remain OPEN/NOT VERIFIED.

## Source-level boundary

`index.html`: fixed bilingual presentation data and fail-neutral scenario selection, text-only DOM projection, disabled action. `preview.test.mjs`: six scoped model and static-entry checks. `preview.browser.test.py`: future ordinary visual interaction check on this exact local HTML only. No dependency on running Browser, another branch, private provider, application access or deployment. Existing Bridge source is unchanged; this source-only candidate stays isolated pending owner review and future ordinary UI admission.
