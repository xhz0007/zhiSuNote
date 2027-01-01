-- 012_normalize_storage_paths.sql
-- Normalize legacy Windows-style attachment storage paths (files\abc.png)
-- to portable POSIX paths (files/abc.png) so a database dump can be moved
-- freely between Windows, macOS and Linux hosts.

UPDATE attachments
SET storage_path = replace(storage_path, E'\\', '/')
WHERE storage_path LIKE '%\%';
