import { describe, expect, it } from "vitest";
import { csv } from "../lib/pos";
describe("Spreadsheet export safety", () => {
  it.each(["=1+1", "+SUM(A1)", "-1+1", "@SUM(A1)", " \t=1+1", "\r\n@SUM(A1)"])(
    "neutralizes untrusted formula-leading text %j", (value) => {
      expect(csv([[value]])).toBe('\uFEFF"\'' + value.replaceAll('"', '""') + '"');
    },
  );
  it("preserves numeric accounting values and safely quotes ordinary text", () => {
    expect(csv([[-100, "Staff", 'A,"B"']])).toBe('\uFEFF"-100","Staff","A,""B"""');
  });
});