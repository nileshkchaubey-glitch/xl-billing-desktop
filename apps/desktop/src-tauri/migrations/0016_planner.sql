-- Planner on Home (#188): jobs to tick and short notes. Additive only: no existing
-- table changes. A line is not a record: it can be changed and deleted, and its words
-- never go to audit_events. The id comes from the form, so a repeated save adds nothing.
CREATE TABLE planner_lines (
 id TEXT PRIMARY KEY CHECK (length(id) = 36),
 business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
 kind TEXT NOT NULL CHECK (kind IN ('JOB','NOTE')),
 text TEXT NOT NULL CHECK (text = trim(text) AND length(text) BETWEEN 1 AND 200),
 -- The day to do the job, or null for any day.
 day TEXT CHECK (day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
 -- The day the job was ticked.
 done_on TEXT CHECK (done_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 CHECK (kind = 'JOB' OR (day IS NULL AND done_on IS NULL))
);
CREATE INDEX planner_lines_done ON planner_lines(business_id, done_on);
