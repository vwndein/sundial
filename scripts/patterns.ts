// Rebuild offering patterns (all campuses) from the offerings already in the database. No ASU requests.
// npm run patterns
import { PrismaClient } from "@prisma/client";
import { recomputePatterns } from "../src/lib/offerings/recompute";

const db = new PrismaClient();
recomputePatterns(db)
  .then((d) => console.log(JSON.stringify(d, null, 2)))
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
