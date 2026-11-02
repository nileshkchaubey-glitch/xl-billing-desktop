-- Versioned schema 8 follows the registered invoice-numbering schema 7.
-- Presentation-only Sales widths; historical financial records are unchanged.
ALTER TABLE workspace_preferences
ADD COLUMN sales_column_widths_json TEXT NOT NULL DEFAULT '{}';
