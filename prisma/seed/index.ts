/**
 * Seed script: `npx prisma db seed` (or `npm run db:seed -- --demo`).
 * - Always: syncs the permission catalogue from code.
 * - With --demo: creates a clearly flagged demo business (Tenant.isDemo = true,
 *   shown in the UI with a "Data Demo" badge). Never run --demo against production.
 */
import "dotenv/config";
import { randomBytes } from "node:crypto";
import { prisma } from "../../src/lib/db";
import { registerBusiness, syncPermissions } from "../../src/modules/tenancy/service";

async function main() {
  await prisma.$transaction((tx) => syncPermissions(tx));
  console.log("✓ Permission catalogue synced");

  if (process.argv.includes("--demo")) {
    if (process.env.NODE_ENV === "production") throw new Error("Refusing to create demo data in production");
    const email = "demo@kasivo.local";
    const exists = await prisma.user.findUnique({ where: { email } });
    if (exists) {
      console.log(`• Demo business already exists (${email})`);
      return;
    }
    const password = randomBytes(9).toString("base64url");
    await registerBusiness(
      { businessName: "Toko Demo KasiVO", outletName: "Outlet Demo", ownerName: "Pemilik Demo", email, password },
      { isDemo: true },
    );
    console.log(`✓ Demo business created. Login: ${email} / ${password}`);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
