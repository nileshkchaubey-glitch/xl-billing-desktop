-- Optional A5 display preferences only. No saved invoice or financial columns change.
ALTER TABLE workspace_preferences
ADD COLUMN print_options_json TEXT NOT NULL DEFAULT '{}';
