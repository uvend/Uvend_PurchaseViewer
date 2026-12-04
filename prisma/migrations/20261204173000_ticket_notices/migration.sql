ALTER TABLE "Ticket" ADD COLUMN "announcementId" TEXT;
CREATE UNIQUE INDEX "Ticket_announcementId_key" ON "Ticket"("announcementId");
ALTER TABLE "Ticket" ADD CONSTRAINT "Ticket_announcementId_fkey" FOREIGN KEY ("announcementId") REFERENCES "Announcement"("id") ON DELETE SET NULL ON UPDATE CASCADE;
