// Emit only verified executor measurements; job logs and artifact text stay private.
export function executorMeasurement(text, request, commit) {
  let d;
  try { d = JSON.parse(text); } catch { return null; }
  if (!d || d.project !== "znect-openmw-se" || d.request_id !== request ||
      d.recipe_sha !== commit || d.build_filesystem !== "/tmp" ||
      d.required_free_bytes !== 20 * 1024 ** 3 || !Number.isSafeInteger(d.free_bytes) ||
      d.free_bytes < 0 || typeof d.linux_x86_64 !== "boolean" ||
      typeof d.sensitive_env_detected !== "boolean" || d.provider_policy_verified !== false ||
      d.native_build_started !== false) return null;
  const checks = [];
  if (!d.linux_x86_64) checks.push("select_linux_x86_64");
  if (d.free_bytes < d.required_free_bytes) checks.push("increase_build_volume");
  if (d.sensitive_env_detected) checks.push("separate_source_reader_from_native_executor");
  return {free_bytes:d.free_bytes, required_free_bytes:d.required_free_bytes,
          linux_x86_64:d.linux_x86_64, sensitive_env_detected:d.sensitive_env_detected,
          provider_policy_verified:false, next_checks:checks};
}
