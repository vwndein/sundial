-- CreateTable
CREATE TABLE "Offering" (
    "term" TEXT NOT NULL,
    "classNbr" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "catalogNbr" TEXT NOT NULL,
    "crseId" TEXT NOT NULL,
    "session" TEXT NOT NULL,
    "location" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "asuOnlineOnly" BOOLEAN NOT NULL,

    CONSTRAINT "Offering_pkey" PRIMARY KEY ("term","classNbr")
);

-- CreateTable
CREATE TABLE "ClassIngest" (
    "term" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "sections" INTEGER NOT NULL,
    "pages" INTEGER NOT NULL,
    "finishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClassIngest_pkey" PRIMARY KEY ("term","subject")
);

-- CreateTable
CREATE TABLE "OfferingPattern" (
    "subject" TEXT NOT NULL,
    "catalogNbr" TEXT NOT NULL,
    "pattern" TEXT NOT NULL,
    "summer" BOOLEAN NOT NULL,
    "fallOffered" INTEGER NOT NULL,
    "fallObserved" INTEGER NOT NULL,
    "springOffered" INTEGER NOT NULL,
    "springObserved" INTEGER NOT NULL,
    "summerOffered" INTEGER NOT NULL,
    "summerObserved" INTEGER NOT NULL,
    "lastOffered" TEXT,
    "confidence" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OfferingPattern_pkey" PRIMARY KEY ("subject","catalogNbr")
);

-- CreateIndex
CREATE INDEX "Offering_subject_catalogNbr_idx" ON "Offering"("subject", "catalogNbr");
