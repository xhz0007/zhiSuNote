-- 004_tags_color.sql: Add color to tags table

ALTER TABLE tags 
ADD COLUMN IF NOT EXISTS color VARCHAR(50) DEFAULT NULL;
