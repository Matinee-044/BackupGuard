import { useEffect, useState } from 'react'
import {
  Server,
  Database,
  Cloud,
  Settings2,
  CircleAlert,
  CheckCircle2,
  MapPin,
  ArrowRight,
  X,
} from 'lucide-react'

const STORAGE_KEY = 'backupGuard.sourceConfigurations'

const sourceDefinitions = [
  {
    id: 1,
    name: 'INET Server',
    type: 'Server Storage',
    location: 'INET Backup Storage',
    icon: Server,
    description: 'Backup files stored on INET server.',
  },
  {
    id: 2,
    name: 'HQ Server 1',
    type: 'Local Server',
    location: '172.18.19.4',
    icon: Database,
    description: 'Backup files stored on Head Office Server 1.',
  },
  {
    id: 3,
    name: 'HQ Server 2',
    type: 'Local Server',
    location: '172.18.19.8',
    icon: Database,
    description: 'Backup files stored on Head Office Server 2.',
  },
  {
    id: 4,
    name: 'Cloud Backup',
    type: 'Cloud Storage',
    location: 'OneDrive',
    icon: Cloud,
    description: 'Backup files stored in OneDrive.',
  },
]

function createDefaultSources() {
  return sourceDefinitions.map((source) => ({
    ...source,
    displayName: source.name,
    folderPath: '',
    configured: false,
  }))
}

function loadSourceConfiguration() {
  try {
    const storedConfiguration = window.localStorage.getItem(STORAGE_KEY)

    if (!storedConfiguration) {
      return { sources: createDefaultSources(), error: '' }
    }

    const configuration = JSON.parse(storedConfiguration)

    if (!configuration || typeof configuration !== 'object' || Array.isArray(configuration)) {
      throw new Error('Stored source configuration has an invalid format.')
    }

    const sources = sourceDefinitions.map((source) => {
      const savedSource = configuration[source.id]

      if (!savedSource || typeof savedSource !== 'object') {
        return {
          ...source,
          displayName: source.name,
          folderPath: '',
          configured: false,
        }
      }

      const savedDisplayName =
        typeof savedSource.displayName === 'string'
          ? savedSource.displayName.trim()
          : ''

      return {
        ...source,
        displayName: savedDisplayName || source.name,
        folderPath:
          typeof savedSource.folderPath === 'string'
            ? savedSource.folderPath
            : '',
        configured: savedSource.configured === true,
      }
    })

    return { sources, error: '' }
  } catch (error) {
    console.error('Unable to load source configuration.', error)
    return {
      sources: createDefaultSources(),
      error: 'Saved settings could not be loaded. You can configure them again.',
    }
  }
}

export default function BackupSources() {
  const [sourceState, setSourceState] = useState(loadSourceConfiguration)
  const [selectedSourceId, setSelectedSourceId] = useState(null)
  const [draft, setDraft] = useState({ displayName: '', folderPath: '' })
  const [validationError, setValidationError] = useState('')

  const selectedSource =
    sourceState.sources.find((source) => source.id === selectedSourceId) || null
  const configuredCount = sourceState.sources.filter(
    (source) => source.configured
  ).length

  useEffect(() => {
    if (selectedSourceId === null) {
      return undefined
    }

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        closeModal()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [selectedSourceId])

  function openModal(source) {
    setSelectedSourceId(source.id)
    setDraft({
      displayName: source.displayName,
      folderPath: source.folderPath,
    })
    setValidationError('')
  }

  function closeModal() {
    setSelectedSourceId(null)
    setValidationError('')
  }

  function handleSave(event) {
    event.preventDefault()

    if (!selectedSource) {
      return
    }

    const displayName = draft.displayName.trim()

    if (!displayName) {
      setValidationError('Display name is required.')
      return
    }

    const updatedSources = sourceState.sources.map((source) =>
      source.id === selectedSource.id
        ? {
            ...source,
            displayName,
            folderPath: draft.folderPath.trim(),
            configured: true,
          }
        : source
    )
    const configuration = Object.fromEntries(
      updatedSources.map((source) => [
        source.id,
        {
          displayName: source.displayName,
          folderPath: source.folderPath,
          configured: source.configured,
        },
      ])
    )

    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(configuration))
    } catch (error) {
      console.error('Unable to save source configuration.', error)
      setSourceState((previous) => ({
        ...previous,
        error: 'Settings could not be saved in this browser.',
      }))
      return
    }

    setSourceState({ sources: updatedSources, error: '' })
    closeModal()
  }

  return (
    <div className="dashboard-content">
      <div className="page-heading">
        <div>
          <h1>Backup Sources</h1>
          <p>Manage and monitor all registered backup locations.</p>
        </div>

        <div className="source-count">
          <Server size={17} />
          <span>4 Registered Sources</span>
        </div>
      </div>

      <div className="source-summary">
        <div>
          <span>Total Sources</span>
          <strong>{sourceState.sources.length}</strong>
        </div>

        <div>
          <span>Configured</span>
          <strong>{configuredCount}</strong>
        </div>

        <div>
          <span>Not Configured</span>
          <strong>{sourceState.sources.length - configuredCount}</strong>
        </div>
      </div>

      <div className="source-list-heading">
        <div>
          <h2>Registered Backup Locations</h2>
          <p>Overview of available backup storage locations.</p>
        </div>
      </div>

      <div className="source-grid">
        {sourceState.sources.map((source) => {
          const SourceIcon = source.icon

          return (
            <div className="source-card" key={source.id}>
              <div className="source-card-top">
                <div className="source-card-icon">
                  <SourceIcon size={23} />
                </div>

                <span
                  className={`status-badge ${
                    source.configured ? 'configured' : 'not-configured'
                  }`}
                >
                  <span className="status-dot" />
                  {source.configured ? 'Configured' : 'Not Configured'}
                </span>
              </div>

              <h3>{source.displayName}</h3>
              <p className="source-type">{source.type}</p>

              <div className="source-location">
                <MapPin size={15} />
                <span>{source.location}</span>
              </div>

              <div className="source-path">
                <span>Folder/Path:</span>
                <strong>{source.folderPath || 'Not specified'}</strong>
              </div>

              <p className="source-description">{source.description}</p>

              <div className="source-card-footer">
                <span>
                  {source.configured ? (
                    <CheckCircle2 size={14} />
                  ) : (
                    <CircleAlert size={14} />
                  )}
                  {source.configured ? 'Frontend settings saved' : 'Setup required'}
                </span>

                <button
                  type="button"
                  onClick={() => openModal(source)}
                  aria-label={`Configure ${source.displayName}`}
                >
                  Configure
                  <ArrowRight size={15} />
                </button>
              </div>
            </div>
          )
        })}
      </div>

      <div className="source-info">
        <Settings2 size={19} />
        <div>
          <strong>Frontend Configuration Only</strong>
          <p>
            Display names and folder paths are saved in this browser only.
            No credentials are collected, and no server connection or path
            verification is performed.
          </p>
        </div>
      </div>

      {sourceState.error && (
        <p className="source-config-error" role="alert">
          {sourceState.error}
        </p>
      )}

      {selectedSource && (
        <div
          className="history-modal-overlay"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              closeModal()
            }
          }}
        >
          <section
            className="history-modal source-config-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="source-config-title"
          >
            <div className="history-modal-heading">
              <div>
                <h2 id="source-config-title">
                  Configure {selectedSource.name}
                </h2>
                <p>
                  {selectedSource.type} · {selectedSource.location}
                </p>
              </div>

              <button
                type="button"
                onClick={closeModal}
                aria-label="Close configuration"
              >
                <X size={20} />
              </button>
            </div>

            <p className="source-config-note">
              Settings are saved in this browser only. This does not connect to
              or verify the backup source.
            </p>

            <form onSubmit={handleSave}>
              <div className="settings-field">
                <label htmlFor="source-display-name">Display Name</label>
                <input
                  id="source-display-name"
                  type="text"
                  value={draft.displayName}
                  onChange={(event) => {
                    setDraft((previous) => ({
                      ...previous,
                      displayName: event.target.value,
                    }))
                    setValidationError('')
                  }}
                  aria-invalid={Boolean(validationError)}
                  aria-describedby={
                    validationError ? 'source-config-error' : undefined
                  }
                  required
                />
              </div>

              <div className="settings-field">
                <label htmlFor="source-folder-path">Folder/Path (optional)</label>
                <input
                  id="source-folder-path"
                  type="text"
                  value={draft.folderPath}
                  onChange={(event) =>
                    setDraft((previous) => ({
                      ...previous,
                      folderPath: event.target.value,
                    }))
                  }
                  placeholder="Leave blank if unknown"
                />
              </div>

              {validationError && (
                <p
                  id="source-config-error"
                  className="source-config-error"
                  role="alert"
                >
                  {validationError}
                </p>
              )}

              <div className="source-config-actions">
                <button
                  type="button"
                  className="settings-outline-btn"
                  onClick={closeModal}
                >
                  Cancel
                </button>
                <button type="submit" className="settings-save-btn">
                  Save
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  )
}
