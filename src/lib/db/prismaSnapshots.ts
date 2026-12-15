// Postgres-backed snapshot store. Needs `npx prisma generate` (run once after `npm install`).
import { PrismaClient, Prisma } from "@prisma/client";
import { paramsKey, type SnapshotSource, type SnapshotStore } from "./snapshots";

export class PrismaSnapshotStore implements SnapshotStore {
  constructor(private readonly db: PrismaClient) {}

  async save(source: SnapshotSource, params: Record<string, string | undefined>, payload: unknown) {
    await this.db.rawSnapshot.create({
      data: {
        source,
        paramsKey: paramsKey(source, params),
        params: params as Prisma.InputJsonValue,
        payload: payload as Prisma.InputJsonValue,
      },
    });
  }

  async prune(keep: number) {
    // Delete everything except the newest `keep` rows for each (source, paramsKey).
    const removed = await this.db.$executeRaw`
      DELETE FROM "RawSnapshot" r
      USING (
        SELECT id, ROW_NUMBER() OVER (PARTITION BY source, "paramsKey" ORDER BY "fetchedAt" DESC) AS rn
        FROM "RawSnapshot"
      ) ranked
      WHERE r.id = ranked.id AND ranked.rn > ${keep}`;
    return removed;
  }
}
