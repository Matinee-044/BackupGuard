import { useEffect, useMemo, useState } from 'react'
import {
  Server, Cloud, Settings2, CircleAlert, CheckCircle2, MapPin,
  ArrowRight, X, RefreshCw, Plus, Database, Save, FlaskConical, Trash2,
} from 'lucide-react'
import {
  getBackupSourceConfigurations,
  getBackupStatus,
  createBackupSource,
  updateBackupSource,
  deleteBackupSource,
  testBackupSource,
  scanBackupSource,
} from '../services/api'
import { useLanguage } from '../i18n/language-context'

const EMPTY_DRAFT = {
  sourceName: '', storageType: 'NETWORK', folderPath: '', onedriveUser: '',
  databaseType: 'UNKNOWN', description: '',
}


const TEST_STATUS_STORAGE_KEY = 'backupguard-source-test-status-v1'

function readSavedTestStatuses() {
  try {
    const parsed = JSON.parse(localStorage.getItem(TEST_STATUS_STORAGE_KEY) || '{}')
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

function saveTestStatus(sourceId, status, message, testedAt) {
  try {
    const current = readSavedTestStatuses()
    current[String(sourceId)] = { status, message, testedAt }
    localStorage.setItem(TEST_STATUS_STORAGE_KEY, JSON.stringify(current))
  } catch {
    // The page still updates for this session if browser storage is unavailable.
  }
}

const statusLabels = {
  FOUND: 'Available', EMPTY: 'Available · No backup files', NOT_CONFIGURED: 'Not Configured',
  UNAVAILABLE: 'Unavailable', RUNNING: 'Running',
}

function iconFor(storageType) {
  return storageType === 'ONEDRIVE' ? Cloud : Server
}

function statusClass(status) {
  return ['FOUND', 'EMPTY'].includes(status) ? 'configured' : 'not-configured'
}

export default function BackupSources() {
  const { localizeTree, formatNumber } = useLanguage()
  const [sources, setSources] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [modalOpen, setModalOpen] = useState(false)
  const [editingSource, setEditingSource] = useState(null)
  const [draft, setDraft] = useState(EMPTY_DRAFT)
  const [busy, setBusy] = useState(false)
  const [testingId, setTestingId] = useState(null)
  const [scanningId, setScanningId] = useState(null)
  const [deletingId, setDeletingId] = useState(null)
  const [notice, setNotice] = useState('')
  const [formError, setFormError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  const availableCount = useMemo(
    () => sources.filter((s) => ['FOUND', 'EMPTY'].includes(s.status)).length,
    [sources],
  )
  const notConfiguredCount = useMemo(
    () => sources.filter((s) => !s.isActive || ['NOT_CONFIGURED', 'UNAVAILABLE'].includes(s.status)).length,
    [sources],
  )

  useEffect(() => {
    let active = true
    async function loadSources() {
      setLoading(true)
      setError('')
      try {
        const [sourceResponse, statusResponse] = await Promise.all([
          getBackupSourceConfigurations(), getBackupStatus(),
        ])
        if (!active) return
        const statusMap = new Map((statusResponse.data || []).map((item) => [String(item.id), item]))
        const savedTestStatuses = readSavedTestStatuses()
        setSources(
  (sourceResponse.data || [])
    .map((item) => {
          const runtime = statusMap.get(String(item.sourceId))
          const savedTest = savedTestStatuses[String(item.id)]
          return {
            ...item,
            status: item.isActive
              ? (savedTest?.status || runtime?.status || 'UNAVAILABLE')
              : 'NOT_CONFIGURED',
            message: item.isActive
              ? (savedTest?.message || runtime?.message || '')
              : '',
            displayName: item.sourceName,
            type: item.storageType === 'ONEDRIVE' ? 'OneDrive Cloud Storage' : 'Network / Local Storage',
            icon: iconFor(item.storageType),
          }
        }))
      } catch (err) {
        if (active) setError(err.message || 'Unable to load Backup Sources.')
      } finally {
        if (active) setLoading(false)
      }
    }
    loadSources()
    return () => { active = false }
  }, [reloadKey])

  function openAddModal() {
    setEditingSource(null)
    setDraft(EMPTY_DRAFT)
    setFormError('')
    setNotice('')
    setModalOpen(true)
  }

  function openEditModal(source) {
    setEditingSource(source)
    setDraft({
      sourceName: source.sourceName,
      storageType: source.storageType,
      folderPath: source.folderPath || '',
      onedriveUser: source.onedriveUser || '',
      databaseType: source.databaseType || 'UNKNOWN',
      description: source.description || '',
      isActive: source.isActive,
    })
    setFormError('')
    setNotice('')
    setModalOpen(true)
  }

  function closeModal() {
    if (!busy) setModalOpen(false)
  }

  async function handleSave(event) {
    event.preventDefault()
    setFormError('')
    if (draft.storageType === 'ONEDRIVE' && !draft.onedriveUser.trim()) {
      setFormError('กรุณากรอกอีเมล Microsoft 365 ที่เป็นเจ้าของ OneDrive')
      return
    }
    if (!draft.sourceName.trim() || !draft.folderPath.trim()) {
      setFormError('กรุณากรอกชื่อ Source และ Folder/Path')
      return
    }
    setBusy(true)
    try {
      const payload = {
        sourceName: draft.sourceName.trim(),
        storageType: draft.storageType,
        folderPath: draft.folderPath.trim(),
        onedriveUser: draft.storageType === 'ONEDRIVE' ? draft.onedriveUser.trim() : '',
        databaseType: draft.databaseType,
        description: draft.description.trim(),
        ...(editingSource ? { isActive: draft.isActive } : {}),
      }
      if (editingSource) await updateBackupSource(editingSource.id, payload)
      else await createBackupSource(payload)
      setModalOpen(false)
      setNotice(editingSource ? 'บันทึกการตั้งค่า Source แล้ว' : 'เพิ่ม Backup Source แล้ว')
      setReloadKey((v) => v + 1)
    } catch (err) {
      setFormError(err.message || 'บันทึกไม่สำเร็จ')
    } finally {
      setBusy(false)
    }
  }

  async function handleDeleteSource(source) {
    if (source.isSystem) {
      setNotice('ไม่สามารถลบ Source หลักของบริษัทได้')
      return
    }

    const confirmed = window.confirm(
      `ยืนยันการลบ Backup Source "${source.sourceName}" หรือไม่?\n\nระบบจะลบประวัติ Scan, รายการไฟล์ และข้อมูล Size Monitoring ของ Source นี้ด้วย การลบไม่สามารถย้อนกลับได้`
    )
    if (!confirmed) return

    setDeletingId(source.id)
    setNotice('')
    setError('')
    try {
      const result = await deleteBackupSource(source.id)
      setNotice(result.message || `ลบ ${source.sourceName} แล้ว`)
      setReloadKey((value) => value + 1)
    } catch (err) {
      setNotice(`ลบ Source ไม่สำเร็จ: ${err.message}`)
    } finally {
      setDeletingId(null)
    }
  }

  async function handleTest(source) {
    setTestingId(source.id)
    setNotice('')
    try {
      const result = await testBackupSource(source.id)
      const connected = result?.connected === true || result?.success === true
      const fileCount = Number(result?.fileCount ?? 0)
      const status = connected
        ? (fileCount > 0 ? 'FOUND' : 'EMPTY')
        : 'UNAVAILABLE'
      const message = result?.message || (
        connected ? 'เชื่อมต่อ Source สำเร็จ' : 'ไม่สามารถเชื่อมต่อ Source ได้'
      )
      const testedAt = new Date().toISOString()

      setSources((current) => current.map((item) => (
        String(item.id) === String(source.id)
          ? { ...item, status, message, lastTestedAt: testedAt }
          : item
      )))
      saveTestStatus(source.id, status, message, testedAt)
      setNotice(message)
    } catch (err) {
      const message = err.message || 'ไม่สามารถเชื่อมต่อ Source ได้'
      const testedAt = new Date().toISOString()
      setSources((current) => current.map((item) => (
        String(item.id) === String(source.id)
          ? { ...item, status: 'UNAVAILABLE', message, lastTestedAt: testedAt }
          : item
      )))
      saveTestStatus(source.id, 'UNAVAILABLE', message, testedAt)
      setNotice(`ทดสอบไม่ผ่าน: ${message}`)
    } finally {
      setTestingId(null)
    }
  }


  async function handleScanSource(source) {
    if (!source.isActive || scanningId !== null) return

    // sourceCode is the stable Backup Source identifier (e.g. CLOUD, HQ-SHARE).
    // source.id is the database row ID used by source-management endpoints.
    const sourceCode = String(source.sourceCode || '').trim()
    if (!sourceCode) {
      setNotice(`Scan ไม่สำเร็จ: ไม่พบรหัส Source ของ ${source.sourceName}`)
      return
    }

    setScanningId(source.id)
    setNotice('')
    try {
      const result = await scanBackupSource(sourceCode)
      const sourceResult = Array.isArray(result.sources)
        ? result.sources.find((item) => item.sourceId === sourceCode)
        : null
      const fileCount = Number(sourceResult?.fileCount ?? result.totalFiles ?? 0)
      const status = sourceResult?.scanStatus || sourceResult?.status || result.scanStatus || 'Unknown'
      setNotice(
        `Scan ${source.sourceName} เสร็จแล้ว: ${status}, พบไฟล์ ${fileCount} ไฟล์ (Scan ID: ${result.scanId})`
      )
      setReloadKey((value) => value + 1)
    } catch (err) {
      setNotice(`Scan ${source.sourceName} ไม่สำเร็จ: ${err.message}`)
    } finally {
      setScanningId(null)
    }
  }

  return localizeTree(
    <div className="dashboard-content">
      <div className="page-heading">
        <div>
          <h1>Backup Sources</h1>
          <p>Manage and monitor all registered backup locations.</p>
        </div>
        <div className="source-count">
          <Server size={17} />
          <span>{loading ? 'Loading Sources...' : `${formatNumber(sources.length)} Registered Sources`}</span>
        </div>
      </div>

      <div className="source-summary">
        <div><span>Total Sources</span><strong>{loading ? '—' : formatNumber(sources.length)}</strong></div>
        <div><span>Available</span><strong>{loading ? '—' : formatNumber(availableCount)}</strong></div>
        <div><span>Inactive / Unavailable</span><strong>{loading ? '—' : formatNumber(notConfiguredCount)}</strong></div>
      </div>

      <div className="source-list-heading">
        <div>
          <h2>Registered Backup Locations</h2>
          <p>เพิ่มแหล่งจัดเก็บ Backup ได้จากหน้านี้ โดยไม่ต้องแก้โค้ดทุกครั้ง</p>
        </div>
        <button type="button" className="settings-save-btn" onClick={openAddModal}>
          <Plus size={16} /> Add Backup Source
        </button>
      </div>

      {notice && <p className="source-config-notice" role="status">{notice}</p>}
      {loading && <div className="history-empty" role="status"><RefreshCw size={24} className="spin"/><strong>Loading Backup Sources...</strong></div>}
      {!loading && error && <div className="history-error-message" role="alert"><strong>Unable to Load Backup Sources</strong><p>{error}</p><button type="button" className="history-view-button" onClick={() => setReloadKey((v) => v + 1)}><RefreshCw size={15}/> Try Again</button></div>}

      {!loading && !error && sources.length > 0 && (
        <div className="source-grid">
          {sources.map((source) => {
            const Icon = source.icon
            return (
              <article className="source-card" key={source.id}>
                <div className="source-card-top">
                  <div className="source-card-icon"><Icon size={23}/></div>
                  <span className={`status-badge ${statusClass(source.status)}`}><span className="status-dot"/>{source.isActive ? (statusLabels[source.status] || source.status) : 'Inactive'}</span>
                </div>
                <h3>{source.sourceName}</h3>
                <p className="source-type">{source.type} · {source.databaseType || 'UNKNOWN'}</p>
                <div className="source-location"><MapPin size={15}/><span>{source.storageType === 'ONEDRIVE' ? 'Microsoft OneDrive' : 'Network / Local Disk'}</span></div>
                <div className="source-path"><span>Folder/Path:</span><strong>{source.folderPath || 'Not specified'}</strong></div>
                 {source.storageType === 'ONEDRIVE' && source.onedriveUser && <div className="source-path"><span>Microsoft 365:</span><strong>{source.onedriveUser}</strong></div>}
                <p className="source-description">{source.message || source.description || `Source code: ${source.sourceCode}`}</p>
                <div className="source-card-footer">
                  <span>{['FOUND', 'EMPTY'].includes(source.status) ? <CheckCircle2 size={14}/> : <CircleAlert size={14}/>} {source.isActive ? (['FOUND', 'EMPTY'].includes(source.status) ? (source.lastTestedAt ? 'Connection test passed' : 'Backend scan available') : 'Check source connection') : 'Disabled — excluded from scans'}</span>
                  <div className="source-card-actions">
                    <button type="button" className="source-action-btn source-action-test" onClick={() => handleTest(source)} disabled={testingId === source.id || scanningId === source.id || !source.isActive} title="Test connection"><FlaskConical size={14}/>{testingId === source.id ? 'Testing...' : 'Test'}</button>
                    <button type="button" className="source-action-btn source-action-scan" onClick={() => handleScanSource(source)} disabled={!source.isActive || scanningId !== null || testingId === source.id} title={`Scan ${source.sourceName} only`}><RefreshCw size={14} className={scanningId === source.id ? 'spin' : ''}/>{scanningId === source.id ? 'Scanning...' : 'Scan'}</button>
                    <button type="button" className="source-action-btn source-action-configure" onClick={() => openEditModal(source)} aria-label={`Configure ${source.sourceName}`}><Settings2 size={14}/> Configure <ArrowRight size={14}/></button>
                    <button
                      type="button"
                      className="source-action-btn source-action-delete"
                      onClick={() => handleDeleteSource(source)}
                      disabled={deletingId === source.id || scanningId === source.id || testingId === source.id}
                      aria-label={`Delete ${source.sourceName}`}
                      title={source.isSystem ? 'Built-in company source cannot be deleted' : 'Delete this backup source'}
                    >
                      <Trash2 size={14}/>{deletingId === source.id ? 'Deleting...' : 'Delete'}
                    </button>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}

      {!loading && !error && sources.length === 0 && <div className="history-empty"><Database size={24}/><strong>No Backup Sources registered</strong><p>กด Add Backup Source เพื่อเพิ่มแหล่งแรก</p></div>}

      <div className="source-info"><Settings2 size={19}/><div><strong>Backend Status</strong><p>การตั้งค่า Source ถูกบันทึกใน PostgreSQL และ Scanner จะอ่านเฉพาะ Source ที่เปิดใช้งาน การทดสอบ Network Share ต้องให้เครื่องที่รัน Backend เข้าถึง Path ได้ ส่วน OneDrive ใช้สิทธิ์ Microsoft Graph ที่ตั้งค่าไว้ใน Backend</p></div></div>

      {modalOpen && (
        <div className="history-modal-overlay" onClick={(event) => { if (event.target === event.currentTarget) closeModal() }}>
          <section className="history-modal source-config-modal" role="dialog" aria-modal="true" aria-labelledby="source-config-title">
            <div className="history-modal-heading">
              <div><h2 id="source-config-title">{editingSource ? `Configure ${editingSource.sourceName}` : 'Add Backup Source'}</h2><p>ตั้งค่าพื้นที่จัดเก็บไฟล์ Backup ที่ต้องการตรวจสอบ</p></div>
              <button type="button" onClick={closeModal} aria-label="Close" disabled={busy}><X size={20}/></button>
            </div>
            <form onSubmit={handleSave}>
              <div className="settings-field"><label htmlFor="source-name">Source Name</label><input id="source-name" value={draft.sourceName} onChange={(e) => setDraft((d) => ({ ...d, sourceName: e.target.value }))} placeholder="เช่น Finance SQL Backup" required maxLength={120}/></div>
              <div className="settings-field"><label htmlFor="source-storage">Storage Type</label><select id="source-storage" value={draft.storageType} onChange={(e) => setDraft((d) => ({ ...d, storageType: e.target.value, folderPath: '' }))} disabled={Boolean(editingSource)}><option value="NETWORK">Hard Disk / Network Share</option><option value="ONEDRIVE">OneDrive</option></select></div>
              {draft.storageType === 'ONEDRIVE' && <div className="settings-field"><label htmlFor="source-onedrive-user">Microsoft 365 Account</label><input id="source-onedrive-user" type="email" value={draft.onedriveUser} onChange={(e) => setDraft((d) => ({ ...d, onedriveUser: e.target.value }))} placeholder="เช่น user@southlandholding.com" required autoComplete="off"/><small>บัญชี Microsoft 365 ที่เป็นเจ้าของ OneDrive และได้รับสิทธิ์จากผู้ดูแลระบบแล้ว</small></div>}
              <div className="settings-field"><label htmlFor="source-path">{draft.storageType === 'ONEDRIVE' ? 'OneDrive Folder Path' : 'Folder Path / UNC Path'}</label><input id="source-path" value={draft.folderPath} onChange={(e) => setDraft((d) => ({ ...d, folderPath: e.target.value }))} placeholder={draft.storageType === 'ONEDRIVE' ? 'เช่น BACKUPSQL หรือ Department/SQL' : String.raw`เช่น \192.168.1.10\backup หรือ D:\Backup`} required/><small>{draft.storageType === 'ONEDRIVE' ? 'ระบุ path ภายใน OneDrive ของบัญชีที่กรอกด้านบน ไม่ต้องใส่ URL' : 'Backend ต้องรันบนเครื่องที่มีสิทธิ์อ่านโฟลเดอร์นี้'}</small></div>
              <div className="settings-field"><label htmlFor="source-db-type">Database Type</label><select id="source-db-type" value={draft.databaseType} onChange={(e) => setDraft((d) => ({ ...d, databaseType: e.target.value }))}><option value="UNKNOWN">Not specified / Mixed</option><option value="MYSQL">MySQL</option><option value="SQL_SERVER">SQL Server</option></select></div>
              <div className="settings-field"><label htmlFor="source-description">Description (optional)</label><input id="source-description" value={draft.description} onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))} placeholder="รายละเอียดของแหล่ง Backup" maxLength={500}/></div>
              {editingSource && <label className="source-active-toggle"><input type="checkbox" checked={Boolean(draft.isActive)} onChange={(e) => setDraft((d) => ({ ...d, isActive: e.target.checked }))}/> เปิดใช้งาน Source นี้ (ปิดแล้วจะไม่ถูกรวมในการ Scan รอบใหม่)</label>}
              {formError && <p className="source-config-error" role="alert">{formError}</p>}
              <div className="source-config-actions"><button type="button" className="settings-outline-btn" onClick={closeModal} disabled={busy}>Cancel</button><button type="submit" className="settings-save-btn" disabled={busy}><Save size={15}/>{busy ? 'Saving...' : 'Save Source'}</button></div>
            </form>
          </section>
        </div>
      )}
    </div>
  )
}
