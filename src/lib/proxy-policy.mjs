const id = "[a-zA-Z0-9-]+";
const loopbackHosts = new Set(["localhost", "127.0.0.1", "[::1]"]);
const rules = {
  GET: [`cameras/${id}/report-code`, "cameras", `cameras/${id}/preview`, "incidents", `incidents/${id}`, `incidents/${id}/clip`, "alerts", "analytics", "analytics/export\\.csv", "users", "models", "evaluations", "privacy-policy", "audit-logs"],
  POST: [`incidents/${id}/response`, "cameras", `incidents/${id}/reviews`, "alerts/[0-9]+/acknowledge", "users", "models", "evaluations", "privacy-policy/retention/run", "mobile-camera-events"],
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
export function mutationOriginAllowed(requestOrigin, requestHostOrigin, configuredOrigin, allowLocalAlias = false) {
  if (sameOrigin(requestOrigin, configuredOrigin || requestHostOrigin)) return true;
  if (!allowLocalAlias || !configuredOrigin || !sameOrigin(requestOrigin, requestHostOrigin)) return false;
  try {
    const host = new URL(requestHostOrigin);
    const configured = new URL(configuredOrigin);
    return host.protocol === "http:" && configured.protocol === host.protocol && host.port === configured.port &&
      loopbackHosts.has(host.hostname) && loopbackHosts.has(configured.hostname);
  } catch { return false; }
}
