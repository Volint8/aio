-- AlterTable
ALTER TABLE "Notification" ADD COLUMN     "event" TEXT;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "notifyPrefs" JSONB NOT NULL DEFAULT '{}';
