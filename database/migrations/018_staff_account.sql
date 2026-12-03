BEGIN;

-- V4 #399: staff (เจ้าหน้าที่) are department employees, not lecturers. They sign in like
-- everyone else, so they keep a row in "lecturer" (the sign-in mapping and the audit log point
-- there), marked with kind 'staff'. A staff account is left out of lecturer lists, the public
-- site and reports. It may enter teaching offerings for lecturers of its own department and read
-- their workload sheets, nothing more.
ALTER TABLE "lecturer" ADD COLUMN "kind" varchar(20) NOT NULL DEFAULT 'lecturer';

ALTER TABLE "lecturer"
  ADD CONSTRAINT "chk_lecturer_kind" CHECK ("kind" IN ('lecturer', 'staff'));

-- A lecturer can no longer be granted the staff role: being staff is the account's kind now.
-- Existing grants are dropped; whoever used one gets a staff account instead.
DELETE FROM "user_role" WHERE "role" = 'staff';

ALTER TABLE "user_role" DROP CONSTRAINT "chk_user_role_role";
ALTER TABLE "user_role"
  ADD CONSTRAINT "chk_user_role_role" CHECK ("role" IN ('executive', 'admin'));

COMMIT;
