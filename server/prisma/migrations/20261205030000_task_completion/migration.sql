-- AlterTable
ALTER TABLE "Task" ADD COLUMN     "completedAt" TIMESTAMP(3),
ADD COLUMN     "loggedAfterFact" BOOLEAN NOT NULL DEFAULT false;
