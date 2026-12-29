
-- BackupGuard: Dynamic Backup Source configuration
-- PostgreSQL Migration
-- Back up the company database before running.

BEGIN;

-- Add configuration columns if they do not exist.
ALTER TABLE public.backup_sources
ADD COLUMN IF NOT EXISTS storage_type VARCHAR(20);

ALTER TABLE public.backup_sources
ADD COLUMN IF NOT EXISTS folder_path VARCHAR(1000);

ALTER TABLE public.backup_sources
ADD COLUMN IF NOT EXISTS database_type VARCHAR(30) NOT NULL DEFAULT 'UNKNOWN';

ALTER TABLE public.backup_sources
ADD COLUMN IF NOT EXISTS description VARCHAR(500);

-- Preserve existing source IDs and names.
-- Configure HQ network backup share.
UPDATE public.backup_sources
SET
    storage_type = 'NETWORK',
    folder_path = COALESCE(
        NULLIF(location, ''),
        E'\\\\172.19.20.41\\backupsql'
    ),
    database_type = 'UNKNOWN',
    description = COALESCE(
        description,
        'Existing network backup share'
    )
WHERE source_code = 'HQ-SHARE';

-- Configure OneDrive backup source.
UPDATE public.backup_sources
SET
    storage_type = 'ONEDRIVE',
    folder_path = COALESCE(
        NULLIF(folder_path, ''),
        'BACKUPSQL'
    ),
    location = 'Microsoft OneDrive',
    database_type = 'UNKNOWN',
    description = COALESCE(
        description,
        'Existing OneDrive backup folder'
    )
WHERE source_code = 'CLOUD';

COMMIT;
