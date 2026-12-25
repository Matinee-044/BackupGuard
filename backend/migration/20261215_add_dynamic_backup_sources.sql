-- BackupGuard: dynamic Backup Source configuration
-- BACK UP backupguard_dev before running this migration.
-- This migration only adds nullable/configuration columns and updates the two existing sources.

DELIMITER $$
DROP PROCEDURE IF EXISTS add_backup_source_column_if_missing$$
CREATE PROCEDURE add_backup_source_column_if_missing(
  IN p_table VARCHAR(64),
  IN p_column VARCHAR(64),
  IN p_definition TEXT
)
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = p_table
      AND COLUMN_NAME = p_column
  ) THEN
    SET @ddl = CONCAT('ALTER TABLE `', p_table, '` ADD COLUMN `', p_column, '` ', p_definition);
    PREPARE stmt FROM @ddl;
    EXECUTE stmt;
    DEALLOCATE PREPARE stmt;
  END IF;
END$$
DELIMITER ;

CALL add_backup_source_column_if_missing('backup_sources', 'storage_type', "VARCHAR(20) NULL DEFAULT NULL");
CALL add_backup_source_column_if_missing('backup_sources', 'folder_path', "VARCHAR(1000) NULL DEFAULT NULL");
CALL add_backup_source_column_if_missing('backup_sources', 'database_type', "VARCHAR(30) NOT NULL DEFAULT 'UNKNOWN'");
CALL add_backup_source_column_if_missing('backup_sources', 'description', "VARCHAR(500) NULL DEFAULT NULL");
DROP PROCEDURE IF EXISTS add_backup_source_column_if_missing;

-- Preserve existing source IDs and names. Set paths from current known configuration.
UPDATE backup_sources
SET storage_type = 'NETWORK',
    folder_path = COALESCE(NULLIF(location, ''), '\\\\172.19.20.41\\backupsql'),
    database_type = 'UNKNOWN',
    description = COALESCE(description, 'Existing network backup share')
WHERE source_code = 'HQ-SHARE';

UPDATE backup_sources
SET storage_type = 'ONEDRIVE',
    folder_path = COALESCE(NULLIF(folder_path, ''), 'BACKUPSQL'),
    location = 'Microsoft OneDrive',
    database_type = 'UNKNOWN',
    description = COALESCE(description, 'Existing OneDrive backup folder')
WHERE source_code = 'CLOUD';
