-- Integration only: register after F02's real migration 0007_numbering.
-- Keep the schema-6 migration registry unchanged on the standalone F04 branch.
ALTER TABLE workspace_preferences
ADD COLUMN sales_column_widths_json TEXT NOT NULL DEFAULT '{}';
