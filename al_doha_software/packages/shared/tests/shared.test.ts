import { describe, expect, it } from "vitest";
import {
  calculateAgeAtRegDate,
  calculateExpiryDate,
  generateUuidV7,
} from "../src/index.js";

describe("@aldoha/shared helpers", () => {
  it("generates unique valid UUIDv7 identifiers", () => {
    const a = generateUuidV7();
    const b = generateUuidV7();
    const uuidV7Regex = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

    expect(a).toMatch(uuidV7Regex);
    expect(b).toMatch(uuidV7Regex);
    expect(a).not.toBe(b);
  });

  it("calculates expiry date as REG. DATE + 90 calendar days", () => {
    expect(calculateExpiryDate("2026-11-28")).toBe("2027-02-26");
    expect(calculateExpiryDate("2024-01-01")).toBe("2024-03-31"); // 2024 leap year
  });

  it("calculates age relative to REG. DATE and recalculates dynamically when REG. DATE changes", () => {
    // Born 2000-06-15
    expect(calculateAgeAtRegDate("2000-06-15", "2026-06-14")).toBe(25);
    expect(calculateAgeAtRegDate("2000-06-15", "2026-06-15")).toBe(26);
    // Re-examined months/years later: REG. DATE changes -> age updates cleanly
    expect(calculateAgeAtRegDate("2000-06-15", "2027-07-01")).toBe(27);
  });
});
