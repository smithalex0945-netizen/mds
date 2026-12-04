/**
 * Pilot seed: creates the first branch and owner account from environment
 * variables. Idempotent — safe to re-run; existing branch/owner are reused.
 *
 * Required env (see apps/api/.env.example):
 *   DATABASE_URL, PILOT_BRANCH_NAME, PILOT_BRANCH_CITY,
 *   PILOT_OWNER_NAME, PILOT_OWNER_EMAIL, PILOT_OWNER_PASSWORD
 *
 * Run after migrations:  npm run db:seed
 * This script never creates demo users; in-memory demo data lives in
 * src/repositories/memory.ts behind SEED_DEMO_USERS (dev/tests only).
 */
import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/auth/passwords";

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} must be set to run the pilot seed`);
  return value;
}

async function main(): Promise<void> {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL must be set to run the pilot seed");
  }
  const branchName = required("PILOT_BRANCH_NAME");
  const branchCity = required("PILOT_BRANCH_CITY");
  const ownerName = required("PILOT_OWNER_NAME");
  const ownerEmail = required("PILOT_OWNER_EMAIL").toLowerCase();
  const ownerPassword = required("PILOT_OWNER_PASSWORD");
  if (ownerPassword.length < 12) {
    throw new Error("PILOT_OWNER_PASSWORD must be at least 12 characters");
  }

  const prisma = new PrismaClient();
  try {
    let branch = await prisma.branch.findFirst({ where: { name: branchName, city: branchCity } });
    if (!branch) {
      branch = await prisma.branch.create({ data: { name: branchName, city: branchCity } });
      console.log(`Created branch ${branch.id} (${branchName}, ${branchCity})`);
    } else {
      console.log(`Branch already exists: ${branch.id}`);
    }

    const existingOwner = await prisma.user.findUnique({ where: { email: ownerEmail } });
    if (existingOwner) {
      console.log(`Owner already exists: ${existingOwner.id} (password unchanged)`);
      return;
    }
    const owner = await prisma.user.create({
      data: {
        name: ownerName,
        email: ownerEmail,
        passwordHash: await hashPassword(ownerPassword),
        role: "OWNER",
        branchId: null,
      },
    });
    console.log(`Created owner ${owner.id} (${ownerEmail}). Change the password after first login.`);
  } finally {
    await prisma.$disconnect();
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
