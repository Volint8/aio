-- AlterTable
ALTER TABLE "Organization" ADD COLUMN     "cycleEnd" TIMESTAMP(3),
ADD COLUMN     "cycleStart" TIMESTAMP(3),
ADD COLUMN     "reviewDue" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "OkrKeyResult" ADD COLUMN     "baseline" TEXT,
ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "objective" TEXT;

-- CreateTable
CREATE TABLE "OkrComment" (
    "id" TEXT NOT NULL,
    "keyResultId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OkrComment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "OkrComment_keyResultId_idx" ON "OkrComment"("keyResultId");

-- AddForeignKey
ALTER TABLE "OkrComment" ADD CONSTRAINT "OkrComment_keyResultId_fkey" FOREIGN KEY ("keyResultId") REFERENCES "OkrKeyResult"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OkrComment" ADD CONSTRAINT "OkrComment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

