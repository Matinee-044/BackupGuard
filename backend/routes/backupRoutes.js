
const express = require('express')

const router = express.Router()

const {
  scanAllBackupFiles,
  scanAllSources
} = require('../services/backupScanner')

// รายชื่อแหล่ง Backup
const backupSources = [
  {
    id: 'INET',
    name: 'INET Server',
    location: 'INET',
    path: process.env.BACKUP_INET_PATH
  },
  {
    id: 'HQ-01',
    name: 'HQ Server 1',
    location: '172.18.19.4',
    path: process.env.BACKUP_HQ1_PATH
  },
  {
    id: 'HQ-02',
    name: 'HQ Server 2',
    location: '172.18.19.8',
    path: process.env.BACKUP_HQ2_PATH
  },
  {
    id: 'CLOUD',
    name: 'Cloud Backup',
    location: 'Cloud',
    path: process.env.BACKUP_CLOUD_PATH
  }
]

// API ตรวจสอบ Backup ทั้งหมด
router.get('/status', async (req, res) => {

  try {

    const results = await scanAllSources(
      backupSources
    )

    res.json({
      success: true,
      checkedAt: new Date().toISOString(),
      data: results
    })

  } catch (error) {

    console.error(error)

    res.status(500).json({
      success: false,
      message: 'Backup scan failed'
    })
  }
})

// แสดงรายละเอียดไฟล์ Backup โดยไม่เปิดเผย path ของ Server
router.get('/files', async (req, res) => {

  const { sourceId } = req.query
  let sources = backupSources

  if (sourceId !== undefined) {

    if (typeof sourceId !== 'string' || !sourceId.trim()) {
      return res.status(400).json({
        success: false,
        message: 'sourceId must be a valid Backup Source ID'
      })
    }

    const selectedSource = backupSources.find(
      source => source.id === sourceId
    )

    if (!selectedSource) {
      return res.status(400).json({
        success: false,
        message: 'Unknown sourceId'
      })
    }

    sources = [selectedSource]
  }

  try {

    const results = await scanAllBackupFiles(sources)

    res.json({
      success: true,
      checkedAt: results.checkedAt,
      data: {
        fileCount: results.fileCount,
        totalSizeBytes: results.totalSizeBytes,
        totalSizeGB: results.totalSizeGB,
        files: results.files,
        sources: results.sources
      }
    })

  } catch (error) {

    console.error(error)

    res.status(500).json({
      success: false,
      message: 'Unable to retrieve backup files'
    })
  }
})

module.exports = router
