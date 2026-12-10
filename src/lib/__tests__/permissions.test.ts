import { describe, expect, it } from "vitest";
import { PERMISSIONS, SYSTEM_ROLES } from "../permissions";

describe("default roles", () => {
  it("only reference known permissions", () => {
    for (const role of Object.values(SYSTEM_ROLES))
      for (const p of role.permissions) expect(PERMISSIONS).toHaveProperty(p);
  });
  it("keeps billing with the owner only", () => {
    const holders = Object.entries(SYSTEM_ROLES).filter(([, r]) => r.permissions.includes("billing.manage"));
    expect(holders.map(([k]) => k)).toEqual(["owner"]);
  });
  it("hides purchase price from cashiers", () => {
    expect(SYSTEM_ROLES.cashier.permissions).not.toContain("product.cost.view");
    expect(SYSTEM_ROLES.cashier.permissions).not.toContain("sale.refund");
  });
});
