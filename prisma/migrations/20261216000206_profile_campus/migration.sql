/*
  Warnings:

  - The primary key for the `OfferingPattern` table will be changed. If it partially fails, the table could be left without primary key constraint.

*/
-- AlterTable
ALTER TABLE "OfferingPattern" DROP CONSTRAINT "OfferingPattern_pkey",
ADD COLUMN     "campus" TEXT NOT NULL DEFAULT 'ALL',
ADD CONSTRAINT "OfferingPattern_pkey" PRIMARY KEY ("campus", "subject", "catalogNbr");

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "campus" TEXT,
ADD COLUMN     "catalogYear" INTEGER;
