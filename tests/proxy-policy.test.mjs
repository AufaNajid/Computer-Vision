import { test } from "node:test";
import assert from "node:assert/strict";
import { allowedProxyRoute, mutationOriginAllowed, sameOrigin } from "../src/lib/proxy-policy.mjs";
test("proxy excludes internal credentials, arbitrary URLs, auth bypass and traversal", () => {
  for (const path of ["internal/events", "internal/cameras/a/configuration", "auth/login", "../internal/events", "https://example.com", "cameras/a/../configuration", "users/a/password/reset"]) assert.equal(allowedProxyRoute("GET", path), false);
  assert.equal(allowedProxyRoute("GET", "cameras/abc-123/preview"), true);
  assert.equal(allowedProxyRoute("GET", "analytics/export.csv"), true);
  assert.equal(allowedProxyRoute("POST", "analytics/export.csv"), false);
  assert.equal(allowedProxyRoute("POST", "incidents/abc-123/reviews"), true);
});
test("mutations require the exact application origin", () => {
  assert.equal(sameOrigin(null, "http://localhost:3000"), false);
  assert.equal(sameOrigin("http://localhost:3001", "http://localhost:3000"), false);
  assert.equal(sameOrigin("https://evil.example", "http://localhost:3000"), false);
  assert.equal(sameOrigin("http://localhost:3000", "http://localhost:3000"), true);
  assert.equal(mutationOriginAllowed("http://127.0.0.1:3000", "http://127.0.0.1:3000", undefined), true);
  assert.equal(mutationOriginAllowed("http://localhost:3000", "http://localhost:3000", undefined), true);
  assert.equal(mutationOriginAllowed("http://localhost:3000", "http://localhost:3000", "http://127.0.0.1:3000"), false);
});

test("development accepts a same-origin loopback alias on the configured port", () => {
  const configured = "http://127.0.0.1:3000";
  const alias = "http://localhost:3000";
  const otherPort = "http://localhost:3001";
  const external = "http://example.com:3000";
  assert.equal(mutationOriginAllowed(alias, alias, configured, true), true);
  assert.equal(mutationOriginAllowed(alias, configured, configured, true), false);
  assert.equal(mutationOriginAllowed(otherPort, otherPort, configured, true), false);
  assert.equal(mutationOriginAllowed(external, external, configured, true), false);
  assert.equal(mutationOriginAllowed(alias, alias, external, true), false);
});

test("response and QR control use authenticated routes with exact methods", () => {
  assert.equal(allowedProxyRoute("GET", "cameras/abc-123/report-code"), true);
  assert.equal(allowedProxyRoute("POST", "cameras/abc-123/report-code"), false);
  assert.equal(allowedProxyRoute("POST", "incidents/abc-123/response"), true);
  assert.equal(allowedProxyRoute("GET", "incidents/abc-123/response"), false);
  assert.equal(allowedProxyRoute("POST", "public/reports"), false);
});
