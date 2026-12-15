// Step 3: load the list of bachelor's majors from degrees.asu.edu/sitemap.xml into the Program table.
//   npm run programs
// One request. College codes are filled in later, the first time a major's requirements are fetched.
import { PrismaClient } from "@prisma/client";
import { AsuClient, DEGREES_BASE } from "../src/lib/asu/client";
import { parseSitemap } from "../src/lib/programs/programs";

const db = new PrismaClient();

async function main() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set. Run: cp .env.example .env");
  await db.$queryRaw`SELECT 1`;
  const degrees = new AsuClient({ baseUrl: DEGREES_BASE, minIntervalMs: 1500 });
  const programs = parseSitemap(await degrees.getText("/sitemap.xml"));
  if (programs.length === 0) throw new Error("No /bachelors/major/ URLs in the sitemap. Did its format change?");
  for (const p of programs) {
    await db.program.upsert({ where: { plan: p.plan }, create: p, update: { campus: p.campus, slug: p.slug } });
  }
  const total = await db.program.count();
  console.log(JSON.stringify({ inSitemap: programs.length, programRows: total, sample: programs.slice(0, 3) }, null, 2));
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
