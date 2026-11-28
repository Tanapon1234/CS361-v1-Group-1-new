BEGIN;

-- V4 #381: when and where a course meets each week, so the lecturer's page can show a weekly
-- timetable. A course has any number of slots, always read and written with the course, so
-- they are kept as a JSON array on the course rather than in a table of their own:
--   [{"weekday": 1, "start": "13:30", "end": "15:00", "room": "LC5-S204"}, ...]
-- weekday is 1 (Monday) to 7 (Sunday). The backend validates each slot; the database only
-- checks the value is an array. Existing courses get an empty schedule.
ALTER TABLE "teaching_offering" ADD COLUMN "schedule" jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE "teaching_offering"
  ADD CONSTRAINT "chk_teaching_offering_schedule" CHECK (jsonb_typeof("schedule") = 'array');

COMMIT;
