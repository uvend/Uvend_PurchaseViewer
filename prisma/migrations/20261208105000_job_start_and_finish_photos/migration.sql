-- AlterTable
ALTER TABLE "Job" ADD COLUMN "startedAt" TIMESTAMP(3);

-- CreateEnum
CREATE TYPE "JobPhotoKind" AS ENUM ('START_METER', 'END_METER', 'END_SITE');

-- CreateTable
CREATE TABLE "JobPhoto" (
    "id" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "userId" TEXT,
    "kind" "JobPhotoKind" NOT NULL,
    "imageName" TEXT NOT NULL,
    "imageMimeType" TEXT NOT NULL,
    "imageBytes" BYTEA NOT NULL,
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "locationStatus" TEXT NOT NULL,
    "meterNumber" TEXT,
    "ocrText" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JobPhoto_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "JobPhoto_jobId_kind_key" ON "JobPhoto"("jobId", "kind");

-- AddForeignKey
ALTER TABLE "JobPhoto" ADD CONSTRAINT "JobPhoto_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobPhoto" ADD CONSTRAINT "JobPhoto_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
