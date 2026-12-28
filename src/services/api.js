const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api/backup'
).replace(/\/$/, '')

const SOURCE_MANAGEMENT_URL = `${API_BASE_URL}/source-management`
const pendingFileRequests = new Map()

async function requestJson(url, options = {}) {
  let response
  try {
    response = await fetch(url, {
      ...options,
      headers: {
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...(options.headers || {}),
      },
    })
  } catch {
    throw new Error('Cannot connect to BackupGuard Backend.')
  }

  let result
  try {
    result = await response.json()
  } catch {
    throw new Error('BackupGuard API returned an invalid response.')
  }

  if (!response.ok || !result.success) {
    throw new Error(result.message || 'BackupGuard request failed.')
  }
  return result
}

async function fetchBackupApi(endpoint, options = {}) {
  return requestJson(`${API_BASE_URL}${endpoint}`, options)
}

export async function getBackupStatus() {
  return fetchBackupApi('/status')
}

export async function getBackupSources() {
  return fetchBackupApi('/sources')
}

export async function getBackupSourceConfigurations() {
  return requestJson(SOURCE_MANAGEMENT_URL)
}

export async function createBackupSource(payload) {
  return requestJson(SOURCE_MANAGEMENT_URL, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export async function updateBackupSource(id, payload) {
  return requestJson(`${SOURCE_MANAGEMENT_URL}/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  })
}

export async function deleteBackupSource(id) {
  return requestJson(`${SOURCE_MANAGEMENT_URL}/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  })
}

export async function testBackupSource(id) {
  return requestJson(`${SOURCE_MANAGEMENT_URL}/${encodeURIComponent(id)}/test`, {
    method: 'POST',
  })
}
export async function getDashboardSummary() {
  return fetchBackupApi('/dashboard-summary')
}

export async function getBackupFiles(sourceId = '') {
  const query = sourceId ? `?sourceId=${encodeURIComponent(sourceId)}` : ''
  const url = `/files${query}`
  if (pendingFileRequests.has(url)) return pendingFileRequests.get(url)

  const request = fetchBackupApi(url)
  pendingFileRequests.set(url, request)
  try {
    return await request
  } finally {
    if (pendingFileRequests.get(url) === request) pendingFileRequests.delete(url)
  }
}


// Scan only the requested Backup Source. When sourceId is omitted (e.g. by
// the scheduler), the backend keeps its existing all-active-sources behavior.
export async function scanBackupSource(sourceId) {
  return fetchBackupApi('/scan', {
    method: 'POST',
    body: JSON.stringify(sourceId ? { sourceId } : {}),
  })
}


export async function getRestoreVerification() {
  return fetchBackupApi('/restore-verification')
}
