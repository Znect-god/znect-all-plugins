import { CircleCiRateLimitError, type NetworkBudget } from "./network-budget";
import { discardResponseBody, fetchWithSafeErrors, readBoundedJson, retryAfterSeconds } from "./security";

const CIRCLECI_API = "https://circleci.com/api/v1.1";
const FETCH_TIMEOUT_MS = 15_000;
const MAX_CIRCLECI_JSON_BYTES = 1_000_000;

/**
 * Read a CircleCI v1.1 endpoint using a fixed origin and bounded response body.
 * The caller must construct paths from fixed project constants and validated IDs.
 */
export async function circleGet<T>(
  token: string,
  path: string,
  budget?: NetworkBudget
): Promise<T> {
  if (!path.startsWith("/") || path.startsWith("//") || path.includes("\\")) {
    throw new Error("Invalid internal CircleCI API path.");
  }

  const url = new URL(`${CIRCLECI_API}${path}`);
  if (
    url.origin !== "https://circleci.com" ||
    !url.pathname.startsWith("/api/v1.1/project/") ||
    url.username !== "" ||
    url.password !== ""
  ) {
    throw new Error("Invalid internal CircleCI API path.");
  }

  const response = await fetchWithSafeErrors(url.toString(), {
    method: "GET",
    headers: { "Circle-Token": token, "Accept": "application/json" },
    redirect: "manual",
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
  }, "CircleCI API", budget);

  if (!response.ok) {
    if(response.status===429&&budget)budget.markRateLimit(new CircleCiRateLimitError(retryAfterSeconds(response.headers.get("retry-after"))));
    await discardResponseBody(response);
    const safeMessage = response.status === 401 || response.status === 403
      ? "CircleCI rejected the configured read-only token. Check the Worker secret."
      : response.status === 429
        ? `CircleCI API rate limit exceeded.${retryAfterSeconds(response.headers.get("retry-after")) === null ? " Retry after the indicated interval." : ` Retry after ${retryAfterSeconds(response.headers.get("retry-after"))} seconds.`}`
        : `CircleCI API returned HTTP ${response.status}.`;
    throw new Error(safeMessage);
  }

  return await readBoundedJson<T>(response, MAX_CIRCLECI_JSON_BYTES,budget);
}
