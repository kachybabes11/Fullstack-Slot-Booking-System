import assert from "node:assert/strict";
import { test } from "node:test";

process.env.JWT_SECRET = "test-only-secret-that-is-at-least-32-bytes-long";
const { createAccessToken, verifyAccessToken } = await import("../utils/authToken.js");

test("access tokens can only be verified with the expected claims", () => {
  const token = createAccessToken({ id: 42 });
  const payload = verifyAccessToken(token);

  assert.equal(payload.sub, "42");
  assert.equal(payload.iss, "reelsbytuzzy-api");
  assert.equal(payload.aud, "reelsbytuzzy-client");
});

test("invalid access tokens are rejected", () => {
  assert.throws(() => verifyAccessToken("not-a-token"));
});
