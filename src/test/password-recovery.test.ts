import { describe, expect, it } from "vitest";
import { passwordRecoveryError } from "@/lib/password-recovery";

describe("Staff password recovery", () => {
  it("rejects passwords shorter than 12 characters", () => {
    expect(passwordRecoveryError("12345678901", "12345678901")).toBe("Use a password of at least 12 characters.");
  });
  it("accepts a matching password of exactly 12 characters", () => {
    expect(passwordRecoveryError("123456789012", "123456789012")).toBeNull();
  });
  it("rejects mismatched confirmation", () => {
    expect(passwordRecoveryError("123456789012", "123456789013")).toBe("Passwords do not match.");
  });
});