-- BackupGuard: Add OneDrive account per backup source
-- Back up backupguard_dev before running.

ALTER TABLE public.backup_sources
ADD COLUMN IF NOT EXISTS onedrive_user VARCHAR(255);