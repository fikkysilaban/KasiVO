import { describe, expect, it } from "vitest";
import { businessDateString, compactDate, formatDateTime } from "../time";

describe("time", () => {
  it("uses the WIB calendar day, not UTC", () => {
    // 2026-12-10 18:30 UTC = 2026-12-11 01:30 WIB
    const t = new Date("2026-12-10T18:30:00Z");
    expect(businessDateString(t)).toBe("2026-12-11");
    expect(businessDateString(t, "UTC")).toBe("2026-12-10");
    expect(compactDate(t)).toBe("20261211");
  });
  it("supports WITA and WIT outlets", () => {
    const t = new Date("2026-12-10T16:30:00Z");
    expect(businessDateString(t, "Asia/Jakarta")).toBe("2026-12-10");
    expect(businessDateString(t, "Asia/Jayapura")).toBe("2026-12-11");
  });
  it("formats for the Indonesian UI", () => {
    expect(formatDateTime(new Date("2026-12-10T10:10:00Z"))).toBe("10 Des 2026, 17.10 WIB");
  });
});
