BEGIN;

-- V4 #354: a course a lecturer taught in one term, kept as the lecturer's own data (like a
-- publication) and attached to a submission line. Until now a taught course was only the
-- text columns course_code / section_no on each line, retyped every round.
--
-- term: 1, 2, or 3 (summer). NULL for offerings converted from older lines, which never
-- recorded a term.
-- entered_by / confirmed_by_owner: same rule as a staff-drafted line (010): staff may
-- create or change an offering for a lecturer in their department, and it stays unconfirmed
-- until the owner confirms it.
CREATE TABLE "teaching_offering" (
  "id" uuid PRIMARY KEY DEFAULT (gen_random_uuid()),
  "lecturer_id" uuid NOT NULL,
  "academic_year" smallint NOT NULL,
  "term" smallint,
  "course_code" varchar(15) NOT NULL,
  "section_no" varchar(10),
  "title" varchar(500),
  "student_count" integer,
  "credits" numeric(5,2),
  "entered_by" uuid NOT NULL,
  "confirmed_by_owner" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT (now()),
  "updated_at" timestamptz NOT NULL DEFAULT (now()),
  CONSTRAINT "chk_teaching_offering_term" CHECK ("term" IS NULL OR "term" IN (1, 2, 3)),
  CONSTRAINT "chk_teaching_offering_student_count" CHECK (
    "student_count" IS NULL OR "student_count" >= 0
  ),
  CONSTRAINT "chk_teaching_offering_credits" CHECK ("credits" IS NULL OR "credits" >= 0)
);

ALTER TABLE "teaching_offering"
  ADD CONSTRAINT "fk_teaching_offering_lecturer"
  FOREIGN KEY ("lecturer_id") REFERENCES "lecturer" ("lecturer_id")
  DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "teaching_offering"
  ADD CONSTRAINT "fk_teaching_offering_entered_by"
  FOREIGN KEY ("entered_by") REFERENCES "lecturer" ("lecturer_id")
  DEFERRABLE INITIALLY IMMEDIATE;

-- The same course and section in the same term is one offering. Converted offerings have no
-- term (and the same course/section can really have been taught in two terms), so they are
-- left out of this rule.
CREATE UNIQUE INDEX "uq_teaching_offering_term" ON "teaching_offering"
  ("lecturer_id", "academic_year", "term", "course_code", (coalesce("section_no", '')))
  WHERE "term" IS NOT NULL;

CREATE INDEX ON "teaching_offering" ("lecturer_id", "academic_year");

-- A line can point at the offering it claims. No ON DELETE action: an offering used on a
-- sheet cannot be deleted from under it. The entry lock trigger (004) compares an explicit
-- column list that does not include this column, so linking works on a submitted sheet too.
ALTER TABLE "submission_entry" ADD COLUMN "teaching_offering_id" uuid;

ALTER TABLE "submission_entry"
  ADD CONSTRAINT "fk_submission_entry_teaching_offering"
  FOREIGN KEY ("teaching_offering_id") REFERENCES "teaching_offering" ("id")
  DEFERRABLE INITIALLY IMMEDIATE;

-- One offering is claimed by at most one line, so its score cannot be counted twice.
CREATE UNIQUE INDEX "uq_submission_entry_teaching_offering" ON "submission_entry"
  ("teaching_offering_id")
  WHERE "teaching_offering_id" IS NOT NULL;

-- Convert existing lines: one offering per line that names a course. Not deduplicated: the
-- term is unknown, so the same course and section may appear twice in a round. The offering
-- reuses its line's id (the two tables have separate id spaces), so no mapping is needed.
-- The line's own columns are left as they are; only the new link is set.
INSERT INTO "teaching_offering" (
  "id", "lecturer_id", "academic_year", "term", "course_code", "section_no", "title",
  "student_count", "credits", "entered_by", "confirmed_by_owner"
)
SELECT
  "entry"."id", "submission"."lecturer_id", "round"."academic_year", NULL,
  "entry"."course_code", "entry"."section_no", "entry"."title",
  "entry"."student_count", "entry"."credits", "entry"."entered_by", true
FROM "submission_entry" AS "entry"
JOIN "submission" ON "submission"."id" = "entry"."submission_id"
JOIN "evaluation_round" AS "round" ON "round"."id" = "submission"."round_id"
WHERE "entry"."course_code" IS NOT NULL;

UPDATE "submission_entry"
SET "teaching_offering_id" = "id"
WHERE "course_code" IS NOT NULL;

COMMIT;
