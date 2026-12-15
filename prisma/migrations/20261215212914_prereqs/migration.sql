-- CreateTable
CREATE TABLE "PrereqParse" (
    "hash" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "promptVersion" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "result" JSONB,
    "ambiguous" BOOLEAN NOT NULL DEFAULT false,
    "error" TEXT,
    "batchId" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PrereqParse_pkey" PRIMARY KEY ("hash")
);

-- CreateTable
CREATE TABLE "PrereqBatch" (
    "id" TEXT NOT NULL,
    "promptVersion" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "requests" INTEGER NOT NULL,
    "status" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "collectedAt" TIMESTAMP(3),

    CONSTRAINT "PrereqBatch_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PrereqParse_status_idx" ON "PrereqParse"("status");
