// Postgres-backed RequirementStore.
import { PrismaClient, Prisma } from "@prisma/client";
import { checksheetSchema } from "../requirements/schema";
import type { RequirementStore, Source, StoredSet } from "../requirements/getRequirements";

export class PrismaRequirementStore implements RequirementStore {
  constructor(private readonly db: PrismaClient) {}

  async getSet(plan: string, year: number): Promise<StoredSet | null> {
    const row = await this.db.requirementSet.findUnique({ where: { plan_catalogYear: { plan, catalogYear: year } } });
    if (!row) return null;
    return {
      plan: row.plan,
      catalogYear: row.catalogYear,
      college: row.college,
      source: row.source as Source,
      sheet: checksheetSchema.parse(row.sheet),
      fetchedAt: row.fetchedAt,
    };
  }

  async putSet(s: StoredSet) {
    const data = {
      college: s.college,
      source: s.source,
      title: s.sheet.title,
      totalCredits: s.sheet.totalCredits,
      upperDivisionCredits: s.sheet.upperDivisionCredits,
      sheet: s.sheet as unknown as Prisma.InputJsonValue,
      fetchedAt: s.fetchedAt,
    };
    await this.db.requirementSet.upsert({
      where: { plan_catalogYear: { plan: s.plan, catalogYear: s.catalogYear } },
      create: { plan: s.plan, catalogYear: s.catalogYear, ...data },
      update: data,
    });
  }

  async getProgram(plan: string) {
    return this.db.program.findUnique({ where: { plan }, select: { campus: true, slug: true, college: true } });
  }

  async setProgramInfo(plan: string, info: { college: string; title: string | null }) {
    // A plan passed with --college may not be in the sitemap table yet; updateMany does nothing then.
    await this.db.program.updateMany({ where: { plan }, data: { college: info.college, title: info.title } });
  }
}
