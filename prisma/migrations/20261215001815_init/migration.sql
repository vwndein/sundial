-- CreateTable
CREATE TABLE "RawSnapshot" (
    "id" SERIAL NOT NULL,
    "source" TEXT NOT NULL,
    "paramsKey" TEXT NOT NULL,
    "params" JSONB NOT NULL,
    "payload" JSONB NOT NULL,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RawSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Course" (
    "crseId" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "catalogNbr" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "unitsMin" DOUBLE PRECISION,
    "unitsMax" DOUBLE PRECISION,
    "repeatable" BOOLEAN NOT NULL DEFAULT false,
    "gsGold" TEXT[],
    "enrollReq" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Course_pkey" PRIMARY KEY ("crseId")
);

-- CreateIndex
CREATE INDEX "RawSnapshot_source_paramsKey_fetchedAt_idx" ON "RawSnapshot"("source", "paramsKey", "fetchedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Course_subject_catalogNbr_key" ON "Course"("subject", "catalogNbr");
