
const crypto = require('crypto')
const { scanAllBackupFiles } = require('../services/backupScanner')
const pool = require('../config/database')
const {
  inspectOneDriveFolder,
  getOneDriveBackupFiles,
} = require('../services/oneDriveService')

const STORAGE_TYPES = new Set(['ONEDRIVE', 'NETWORK'])
const DATABASE_TYPES = new Set(['MYSQL', 'SQL_SERVER', 'UNKNOWN'])

const SOURCE_SELECT = `
  SELECT id, source_code, source_name, location, is_active,
         storage_type, folder_path, database_type, description, onedrive_user
  FROM backup_sources
`

function cleanText(value, max = 255) {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

function parseBoolean(value, fallback = false) {
  if (value === undefined || value === null || value === '') return fallback
  if (value === true || value === 1 || value === '1' || value === 'true') return true
  if (value === false || value === 0 || value === '0' || value === 'false') return false
  return null
}

function getStorageConfig(source) {
  const storageType = String(
    source.storage_type || (
      source.source_code === 'CLOUD' ? 'ONEDRIVE' :
      source.source_code === 'HQ-SHARE' ? 'NETWORK' : ''
    )
  ).trim().toUpperCase()

  let folderPath = cleanText(source.folder_path, 1000)

  if (!folderPath && source.source_code === 'CLOUD') {
    folderPath = cleanText(process.env.ONEDRIVE_FOLDER || 'BACKUPSQL', 1000)
  } else if (!folderPath && source.source_code === 'HQ-SHARE') {
    folderPath = cleanText(process.env.BACKUP_HQ_SHARE_PATH || source.location, 1000)
  } else if (!folderPath && storageType === 'NETWORK') {
    folderPath = cleanText(source.location, 1000)
  }

  return { storageType, folderPath, onedriveUser: cleanText(source.onedrive_user || (source.source_code === 'CLOUD' ? process.env.ONEDRIVE_USER : ''), 255) }
}

function validateStoragePath(storageType, folderPath) {
  if (!STORAGE_TYPES.has(storageType)) {
    return 'กรุณาเลือก Storage Type เป็น OneDrive หรือ Network Share'
  }

  if (!folderPath) return 'กรุณาระบุ Folder Path'

  if (storageType === 'NETWORK' && !(/^(?:[A-Za-z]:\\|\\\\|\/)/.test(folderPath))) {
    return 'Network Share ต้องเป็น Local Path หรือ UNC Path เช่น C:\\Backup หรือ \\\\server\\share'
  }

  if (storageType === 'ONEDRIVE' && (folderPath.includes('://') || folderPath.startsWith('/'))) {
    return 'OneDrive ต้องระบุชื่อโฟลเดอร์หรือ path ภายใน OneDrive ไม่ใช่ URL หรือ path ในเครื่อง'
  }

  return ''
}

function mapSource(row) {
  const { storageType, folderPath, onedriveUser } = getStorageConfig(row)

  return {
    id: Number(row.id),
    sourceId: row.source_code,
    sourceCode: row.source_code,
    sourceName: row.source_name,
    name: row.source_name,
    location: row.location || '',
    storageType,
    folderPath,
    onedriveUser,
    databaseType: row.database_type || 'UNKNOWN',
    description: row.description || '',
    isActive: parseBoolean(row.is_active, false) === true,
    isSystem: ['HQ-SHARE', 'CLOUD'].includes(row.source_code),
  }
}

async function listSources(req, res) {
  try {
    const result = await pool.query(
      `${SOURCE_SELECT} ORDER BY is_active DESC, id ASC`
    )

    return res.json({
      success: true,
      total: result.rows.length,
      data: result.rows.map(mapSource),
    })
  } catch (error) {
    console.error('LIST BACKUP SOURCES ERROR:', error)
    return res.status(500).json({
      success: false,
      message: 'ไม่สามารถโหลด Backup Sources ได้',
      error: error.message,
    })
  }
}

async function createSource(req, res) {
  const sourceName = cleanText(req.body?.sourceName, 100)
  const storageType = cleanText(req.body?.storageType, 20).toUpperCase()
  const folderPath = cleanText(req.body?.folderPath, 1000)
  const onedriveUser = cleanText(req.body?.onedriveUser, 255).toLowerCase()
  const databaseType = cleanText(req.body?.databaseType || 'UNKNOWN', 30).toUpperCase()
  const description = cleanText(req.body?.description, 500)

  const validationError = validateStoragePath(storageType, folderPath)

  if (
    !sourceName ||
    !STORAGE_TYPES.has(storageType) ||
    !DATABASE_TYPES.has(databaseType) ||
    validationError ||
    (storageType === 'ONEDRIVE' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(onedriveUser))
  ) {
    return res.status(400).json({
      success: false,
      message: validationError || 'กรุณากรอกชื่อ Source และประเภทฐานข้อมูลให้ถูกต้อง',
    })
  }

  const sourceCode = `CUSTOM-${crypto.randomUUID().replace(/-/g, '').slice(0, 12).toUpperCase()}`

  try {
    const inserted = await pool.query(`
      INSERT INTO backup_sources
        (source_code, source_name, location, is_active,
         storage_type, folder_path, database_type, description, onedrive_user)
      VALUES ($1, $2, $3, TRUE, $4, $5, $6, $7, $8)
      RETURNING id
    `, [
      sourceCode,
      sourceName,
      storageType === 'ONEDRIVE' ? 'Microsoft OneDrive' : folderPath,
      storageType,
      folderPath,
      databaseType,
      description || null,
      storageType === 'ONEDRIVE' ? onedriveUser : null,
    ])

    const result = await pool.query(
      `${SOURCE_SELECT} WHERE id = $1 LIMIT 1`,
      [inserted.rows[0].id]
    )

    return res.status(201).json({
      success: true,
      message: 'เพิ่ม Backup Source แล้ว',
      data: mapSource(result.rows[0]),
    })
  } catch (error) {
    console.error('CREATE BACKUP SOURCE ERROR:', error)
    return res.status(500).json({
      success: false,
      message: 'ไม่สามารถเพิ่ม Backup Source ได้',
      error: error.message,
    })
  }
}

async function updateSource(req, res) {
  const id = Number(req.params.id)

  if (!Number.isSafeInteger(id) || id < 1) {
    return res.status(400).json({
      success: false,
      message: 'Source ID ไม่ถูกต้อง',
    })
  }

  const sourceName = cleanText(req.body?.sourceName, 100)
  const folderPath = cleanText(req.body?.folderPath, 1000)
  const onedriveUser = cleanText(req.body?.onedriveUser, 255).toLowerCase()
  const description = cleanText(req.body?.description, 500)
  const databaseType = cleanText(req.body?.databaseType || 'UNKNOWN', 30).toUpperCase()
  const isActive = parseBoolean(req.body?.isActive, null)

  if (!sourceName || !folderPath || !DATABASE_TYPES.has(databaseType) || isActive === null) {
    return res.status(400).json({
      success: false,
      message: 'ข้อมูล Source ไม่ถูกต้อง หรือค่า isActive ต้องเป็น true/false',
    })
  }

  try {
    const existing = await pool.query(
      `SELECT id, source_code, storage_type, location, onedrive_user
       FROM backup_sources
       WHERE id = $1
       LIMIT 1`,
      [id]
    )

    if (!existing.rows.length) {
      return res.status(404).json({
        success: false,
        message: 'ไม่พบ Backup Source',
      })
    }

    const source = existing.rows[0]
    const { storageType } = getStorageConfig(source)
    const validationError = validateStoragePath(storageType, folderPath)

    if (validationError) {
      return res.status(400).json({
        success: false,
        message: validationError,
      })
    }
    const effectiveOneDriveUser = onedriveUser || (source.source_code === 'CLOUD' ? source.onedrive_user || process.env.ONEDRIVE_USER || '' : '')
    if (storageType === 'ONEDRIVE' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(effectiveOneDriveUser)) {
      return res.status(400).json({ success: false, message: 'กรุณาระบุอีเมล Microsoft 365 ของ OneDrive' })
    }

    await pool.query(`
      UPDATE backup_sources
      SET source_name = $1,
          location = $2,
          folder_path = $3,
          database_type = $4,
          description = $5,
          is_active = $6,
          onedrive_user = $7
      WHERE id = $8
    `, [
      sourceName,
      storageType === 'ONEDRIVE' ? 'Microsoft OneDrive' : folderPath,
      folderPath,
      databaseType,
      description || null,
      isActive,
      storageType === 'ONEDRIVE' ? effectiveOneDriveUser : null,
      id,
    ])

    const result = await pool.query(
      `${SOURCE_SELECT} WHERE id = $1 LIMIT 1`,
      [id]
    )

    return res.json({
      success: true,
      message: 'บันทึกการตั้งค่าแล้ว',
      data: mapSource(result.rows[0]),
    })
  } catch (error) {
    console.error('UPDATE BACKUP SOURCE ERROR:', error)
    return res.status(500).json({
      success: false,
      message: 'ไม่สามารถแก้ไข Backup Source ได้',
      error: error.message,
    })
  }
}

async function deleteSource(req, res) {
  const id = Number(req.params.id)

  if (!Number.isSafeInteger(id) || id < 1) {
    return res.status(400).json({ success: false, message: 'Source ID ไม่ถูกต้อง' })
  }

  try {
    const existing = await pool.query(
      'SELECT id, source_code FROM backup_sources WHERE id = $1 LIMIT 1',
      [id]
    )

    if (!existing.rows.length) {
      return res.status(404).json({ success: false, message: 'ไม่พบ Backup Source' })
    }

    // Protect built-in sources; deactivate custom sources without deleting scan history.
    if (['CLOUD', 'HQ-SHARE'].includes(existing.rows[0].source_code)) {
      return res.status(400).json({
        success: false,
        message: 'ไม่อนุญาตให้ลบ Source หลักของระบบ',
      })
    }

    await pool.query(
      'UPDATE backup_sources SET is_active = FALSE WHERE id = $1',
      [id]
    )

    return res.json({
      success: true,
      message: 'ปิดใช้งาน Backup Source แล้ว โดยเก็บประวัติการสแกนและไฟล์เดิมไว้',
    })
  } catch (error) {
    console.error('DEACTIVATE BACKUP SOURCE ERROR:', error)
    return res.status(500).json({
      success: false,
      message: 'ไม่สามารถปิดใช้งาน Backup Source ได้',
      error: error.message,
    })
  }
}

async function testSource(req, res) {
  const id = Number(req.params.id)

  if (!Number.isSafeInteger(id) || id < 1) {
    return res.status(400).json({
      success: false,
      connected: false,
      message: 'Source ID ไม่ถูกต้อง',
    })
  }

  try {
    const result = await pool.query(
      `${SOURCE_SELECT} WHERE id = $1 LIMIT 1`,
      [id]
    )

    if (!result.rows.length) {
      return res.status(404).json({
        success: false,
        connected: false,
        message: 'ไม่พบ Backup Source',
      })
    }

    const source = result.rows[0]
    const { storageType, folderPath } = getStorageConfig(source)
    const validationError = validateStoragePath(storageType, folderPath)

    if (validationError) throw new Error(validationError)

    if (storageType === 'ONEDRIVE') {
      const onedriveUser = cleanText(source.onedrive_user || (source.source_code === 'CLOUD' ? process.env.ONEDRIVE_USER : ''), 255)
      if (!onedriveUser) throw new Error('กรุณากำหนดอีเมล Microsoft 365 ให้ OneDrive Source นี้')
      const folder = await inspectOneDriveFolder(folderPath, onedriveUser)
      const files = await getOneDriveBackupFiles(folderPath, onedriveUser)

      return res.json({
        success: true,
        connected: true,
        status: files.length > 0 ? 'FOUND' : 'EMPTY',
        message: `เชื่อมต่อ OneDrive สำเร็จ พบไฟล์ Backup ${files.length} ไฟล์`,
        folder: folder.folderName,
        fileCount: files.length,
      })
    }

    const scanResult = await scanAllBackupFiles([{
      id: source.source_code,
      name: source.source_name,
      path: folderPath,
      followSymbolicLinks: true,
    }])

    const scanSource = scanResult.sources?.[0]

    if (!scanSource || scanSource.status === 'UNAVAILABLE') {
      throw new Error(scanSource?.message || 'ไม่สามารถเข้าถึง Network Share ได้')
    }

    return res.json({
      success: true,
      connected: true,
      status: Number(scanSource.fileCount || 0) > 0 ? 'FOUND' : 'EMPTY',
      message: `เชื่อมต่อ Network Share สำเร็จ พบไฟล์ Backup ${Number(scanSource.fileCount || 0)} ไฟล์`,
      fileCount: Number(scanSource.fileCount || 0),
      totalSizeGB: Number(scanSource.sizeGB || 0),
    })
  } catch (error) {
    console.error('TEST BACKUP SOURCE ERROR:', error)

    return res.status(400).json({
      success: false,
      connected: false,
      status: 'UNAVAILABLE',
      message: error.message || 'ไม่สามารถเชื่อมต่อ Source ได้',
    })
  }
}

module.exports = {
  listSources,
  createSource,
  updateSource,
  deleteSource,
  testSource,
}
