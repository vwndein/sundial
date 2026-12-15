/*
  Warnings:

  - The primary key for the `Course` table will be changed. If it partially fails, the table could be left without primary key constraint.

*/
-- DropIndex
DROP INDEX "Course_subject_catalogNbr_key";

-- AlterTable
ALTER TABLE "Course" DROP CONSTRAINT "Course_pkey",
ADD CONSTRAINT "Course_pkey" PRIMARY KEY ("subject", "catalogNbr");

-- CreateIndex
CREATE INDEX "Course_crseId_idx" ON "Course"("crseId");
