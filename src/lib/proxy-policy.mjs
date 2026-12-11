const id = "[a-zA-Z0-9-]+";
const rules = {
  GET: [`cameras/${id}/report-code`, "cameras", `cameras/${id}/preview`, "incidents", `incidents/${id}`, `incidents/${id}/clip`, "alerts", "analytics", "analytics/export\\.csv", "users", "models", "evaluations", "privacy-policy", "audit-logs"],
  POST: [`incidents/${id}/response`, "cameras", `incidents/${id}/reviews`, "alerts/[0-9]+/acknowledge", "users", "models", "evaluations", "privacy-policy/retention/run"],
  PATCH: [`cameras/${id}`, `users/${id}`, "privacy-policy"],
};
export function allowedProxyRoute(method, path) {
  return (rules[method] || []).some((rule) => new RegExp(`^${rule}$`).test(path));
}
export function sameOrigin(requestOrigin, expectedOrigin) {
  if (!requestOrigin) return false;
  try { return new URL(requestOrigin).origin === new URL(expectedOrigin).origin; }
  catch { return false; }
}
export function mutationOriginAllowed(requestOrigin, requestHostOrigin, configuredOrigin) {
  return sameOrigin(requestOrigin, configuredOrigin || requestHostOrigin);
}
