import { describe, expect, it } from "vitest";
import { istDateTime } from "../lib/pos";

describe("IST log timestamps", () => {
  it("converts a UTC log timestamp to IST with an explicit offset", () => {
    expect(istDateTime(Date.parse("2026-12-29T04:23:00+00:00"))).toBe(
      "29 Dec 2026, 09:53:00 am IST (UTC+05:30)",
    );
  });

  it("rolls the displayed date forward at midnight in India", () => {
    expect(istDateTime(Date.parse("2026-12-29T20:00:00Z"))).toBe(
      "30 Dec 2026, 01:30:00 am IST (UTC+05:30)",
    );
  });

  it("formats equivalent stored offsets as the same instant", () => {
    expect(istDateTime(Date.parse("2026-12-29T09:53:00+05:30"))).toBe(
      istDateTime(Date.parse("2026-12-29T04:23:00+00:00")),
    );
  });
});