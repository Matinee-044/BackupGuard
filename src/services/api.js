
const pendingFileRequests = new Map()

export async function getBackupStatus() {
  const response = await fetch('/api/backup/status')

  if (!response.ok) {
    throw new Error('Cannot retrieve backup status')
  }

  const result = await response.json()

  if (!result.success) {
    throw new Error(result.message)
  }

  return result
}

async function fetchBackupFiles(url) {
  let response

  try {
    response = await fetch(url)
  } catch {
    throw new Error('Cannot connect to BackupGuard Backend.')
  }

  let result

  try {
    result = await response.json()
  } catch {
    throw new Error('Backup Files API returned an invalid response.')
  }

  if (!response.ok) {
    throw new Error(result.message || 'Cannot retrieve backup files.')
  }

  if (!result.success) {
    throw new Error(result.message || 'Cannot retrieve backup files.')
  }

  return result
}

export function getBackupFiles(sourceId = '') {
  const query = sourceId ? `?sourceId=${encodeURIComponent(sourceId)}` : ''
  const url = `/api/backup/files${query}`
  const existingRequest = pendingFileRequests.get(url)

  if (existingRequest) {
    return existingRequest
  }

  const request = fetchBackupFiles(url)
  pendingFileRequests.set(url, request)

  request.then(
    () => {
      if (pendingFileRequests.get(url) === request) {
        pendingFileRequests.delete(url)
      }
    },
    () => {
      if (pendingFileRequests.get(url) === request) {
        pendingFileRequests.delete(url)
      }
    }
  )

  return request
}
