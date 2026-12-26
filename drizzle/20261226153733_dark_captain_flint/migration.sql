CREATE TABLE "ranking" (
	"user_id" text,
	"album_id" text,
	"position" integer NOT NULL,
	CONSTRAINT "ranking_pkey" PRIMARY KEY("user_id","album_id")
);
--> statement-breakpoint
CREATE UNIQUE INDEX "ranking_userId_position_uidx" ON "ranking" ("user_id","position");--> statement-breakpoint
ALTER TABLE "ranking" ADD CONSTRAINT "ranking_user_id_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE;