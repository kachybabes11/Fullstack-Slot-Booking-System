import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import {
  isAdminUser,
  isConfiguredAdminEmail,
} from "../utils/adminAccess.js";

const originalAdminEmail = process.env.ADMIN_EMAIL;

afterEach(() => {
  if (originalAdminEmail === undefined) {
    delete process.env.ADMIN_EMAIL;
  } else {
    process.env.ADMIN_EMAIL = originalAdminEmail;
  }
});

test("configured administrator email grants admin access case-insensitively", () => {
  process.env.ADMIN_EMAIL = "owner@example.com";

  assert.equal(isConfiguredAdminEmail(" Owner@Example.com "), true);
  assert.equal(isConfiguredAdminEmail("someone@example.com"), false);
  assert.equal(isAdminUser({ email: " Owner@Example.com " }), true);
  assert.equal(isAdminUser({ email: "someone@example.com" }), false);
});

test("database admin role still grants admin access without an email setting", () => {
  delete process.env.ADMIN_EMAIL;

  assert.equal(isAdminUser({ is_admin: true }), true);
  assert.equal(isAdminUser({ role: "admin" }), true);
  assert.equal(isAdminUser({ email: "owner@example.com" }), false);
});
