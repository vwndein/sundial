-- CreateTable
CREATE TABLE "Program" (
    "plan" TEXT NOT NULL,
    "campus" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT,
    "college" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Program_pkey" PRIMARY KEY ("plan")
);

-- CreateTable
CREATE TABLE "RequirementSet" (
    "plan" TEXT NOT NULL,
    "catalogYear" INTEGER NOT NULL,
    "college" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "title" TEXT,
    "totalCredits" DOUBLE PRECISION,
    "upperDivisionCredits" DOUBLE PRECISION,
    "sheet" JSONB NOT NULL,
    "fetchedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RequirementSet_pkey" PRIMARY KEY ("plan","catalogYear")
);
