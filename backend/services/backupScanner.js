
const fs = require('fs/promises')
const path = require('path')

// นามสกุลไฟล์ Backup ที่ระบบรองรับ
const BACKUP_EXTENSIONS = [
  '.sql',
  '.bak',
  '.zip',
  '.rar',
  '.7z',
  '.gz',
  '.dump'
]

// แปลง Bytes เป็น GB
function convertToGB(bytes) {
  return Number(
    (bytes / (1024 ** 3)).toFixed(2)
  )
}

// ค้นหาไฟล์ Backup ภายในโฟลเดอร์
async function readBackupFiles(directory) {

  const results = []

  async function scan(currentPath) {

    const entries = await fs.readdir(
      currentPath,
      { withFileTypes: true }
    )

    for (const entry of entries) {

      const fullPath = path.join(
        currentPath,
        entry.name
      )

      // ข้าม Symbolic Link
      if (entry.isSymbolicLink()) {
        continue
      }

      // ตรวจสอบโฟลเดอร์ย่อย
      if (entry.isDirectory()) {
        await scan(fullPath)
        continue
      }

      // ตรวจสอบเฉพาะไฟล์
      if (entry.isFile()) {

        const extension = path.extname(
          entry.name
        ).toLowerCase()

        if (!BACKUP_EXTENSIONS.includes(extension)) {
          continue
        }

        const stats = await fs.stat(fullPath)

        results.push({
          fileName: entry.name,
          extension,
          sizeBytes: stats.size,
          sizeGB: convertToGB(stats.size),
          modifiedAt: stats.mtime.toISOString()
        })
      }
    }
  }

  await scan(directory)

  return results
}

// สแกนไฟล์และสรุปผลสำหรับ Backup Source หนึ่งแหล่ง
async function scanBackupFilesForSource(source) {

  const sourceInfo = {
    sourceId: source.id,
    sourceName: source.name
  }

  if (!source.path) {

    return {
      ...sourceInfo,
      status: 'NOT_CONFIGURED',
      fileCount: 0,
      totalSizeBytes: 0,
      totalSizeGB: 0,
      files: []
    }
  }

  try {

    const files = (await readBackupFiles(source.path)).map(file => ({
      ...file,
      sourceId: source.id,
      sourceName: source.name
    }))

    const totalSizeBytes = files.reduce(
      (sum, file) => sum + file.sizeBytes,
      0
    )

    return {
      ...sourceInfo,
      status: files.length ? 'FOUND' : 'EMPTY',
      fileCount: files.length,
      totalSizeBytes,
      totalSizeGB: convertToGB(totalSizeBytes),
      files
    }

  } catch {

    return {
      ...sourceInfo,
      status: 'UNAVAILABLE',
      fileCount: 0,
      totalSizeBytes: 0,
      totalSizeGB: 0,
      files: [],
      message: 'Cannot access backup location'
    }
  }
}

// สแกนและสรุปไฟล์ของ Backup Sources ที่ระบุ
async function scanAllBackupFiles(sources) {

  const sourceResults = await Promise.all(
    sources.map(source => scanBackupFilesForSource(source))
  )
  const files = sourceResults.flatMap(source => source.files)
  const totalSizeBytes = sourceResults.reduce(
    (sum, source) => sum + source.totalSizeBytes,
    0
  )

  return {
    checkedAt: new Date().toISOString(),
    fileCount: files.length,
    totalSizeBytes,
    totalSizeGB: convertToGB(totalSizeBytes),
    files,
    sources: sourceResults.map((source) => ({
      sourceId: source.sourceId,
      sourceName: source.sourceName,
      status: source.status,
      fileCount: source.fileCount,
      totalSizeBytes: source.totalSizeBytes,
      totalSizeGB: source.totalSizeGB,
      ...(source.message ? { message: source.message } : {})
    }))
  }
}

// ตรวจสอบ Backup แต่ละแหล่ง
async function scanBackupSource(source) {

  const baseResult = {
    id: source.id,
    name: source.name,
    location: source.location,
    checkedAt: new Date().toISOString()
  }

  if (!source.path) {

    return {
      ...baseResult,
      status: 'NOT_CONFIGURED',
      fileCount: 0,
      sizeGB: 0,
      latestBackup: null,
      databaseCount: null
    }
  }

  try {

    const files = await readBackupFiles(
      source.path
    )

    const totalBytes = files.reduce(
      (sum, file) => sum + file.sizeBytes,
      0
    )

    const latestFile = files.length
      ? files.reduce((a, b) =>
          new Date(a.modifiedAt) >
          new Date(b.modifiedAt) ? a : b
        )
      : null

    return {
      ...baseResult,
      status: files.length ? 'FOUND' : 'EMPTY',
      fileCount: files.length,
      sizeGB: convertToGB(totalBytes),
      latestBackup: latestFile?.modifiedAt || null,
      databaseCount: null
    }

  } catch {

    return {
      ...baseResult,
      status: 'UNAVAILABLE',
      fileCount: 0,
      sizeGB: 0,
      latestBackup: null,
      databaseCount: null,
      message: 'Cannot access backup location'
    }
  }
}

// ตรวจสอบ Backup ทุกแหล่ง
async function scanAllSources(sources) {

  return Promise.all(
    sources.map(source =>
      scanBackupSource(source)
    )
  )
}

module.exports = {
  readBackupFiles,
  scanBackupFilesForSource,
  scanAllBackupFiles,
  scanBackupSource,
  scanAllSources
}
