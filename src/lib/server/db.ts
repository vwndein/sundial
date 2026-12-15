// One PrismaClient per server process (Next dev reloads modules; without this it opens a pool per reload).
import { PrismaClient } from "@prisma/client";

const g = globalThis as unknown as { sundialDb?: PrismaClient };
export const db = g.sundialDb ?? new PrismaClient();
if (process.env.NODE_ENV !== "production") g.sundialDb = db;
