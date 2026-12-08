import { AlertTriangle, Archive, FilePlus2, Pencil, Plus, Tag, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Button } from '../ui/Button'
import { DialogShell } from '../ui/DialogShell'
import { useDexieLiveQuery } from '../../hooks/useDexieLiveQuery'
import {
  createJournalCategory,
  deleteJournalTemplate,
  deleteOrArchiveJournalCategory,
  getAvailableCategoryNames,
  JournalOrganizationError,
  listJournalCategories,
  listJournalTemplates,
  renameJournalCategory,
  saveJournalTemplate,
} from '../../services/journalOrganizationService'
import type { EntityId, JournalTemplate } from '../../types/domain'

interface JournalOrganizationDialogProps {
  open: boolean
  profileId: EntityId
  onClose: () => void
}

export function JournalOrganizationDialog({
  open,
  profileId,
  onClose,
}: JournalOrganizationDialogProps) {
  const [tab, setTab] = useState<'categories' | 'templates'>('categories')
  const [newCategoryName, setNewCategoryName] = useState('')
  const [renamingId, setRenamingId] = useState<EntityId | null>(null)
  const [renameValue, setRenameValue] = useState('')

  const [editingTemplateId, setEditingTemplateId] = useState<EntityId | null>(null)
  const [tplName, setTplName] = useState('')
  const [tplTitle, setTplTitle] = useState('')
  const [tplDesc, setTplDesc] = useState('')
  const [tplNotes, setTplNotes] = useState('')
  const [tplCategory, setTplCategory] = useState('')

  const [error, setError] = useState<string | null>(null)

  const categoriesQuery = useDexieLiveQuery(
    async () => (open ? listJournalCategories(profileId) : []),
    [open, profileId],
  )
  const templatesQuery = useDexieLiveQuery(
    async () => (open ? listJournalTemplates(profileId) : []),
    [open, profileId],
  )

  const categories = categoriesQuery.status === 'ready' ? categoriesQuery.value : []
  const templates = templatesQuery.status === 'ready' ? templatesQuery.value : []
  const availableNames = getAvailableCategoryNames(categories)

  const handleAddCategory = async () => {
    setError(null)
    try {
      await createJournalCategory(profileId, newCategoryName)
      setNewCategoryName('')
    } catch (err) {
      setError(err instanceof JournalOrganizationError ? err.message : 'Could not add category.')
    }
  }

  const handleRenameCategory = async (categoryId: EntityId) => {
    setError(null)
    try {
      await renameJournalCategory(categoryId, profileId, renameValue)
      setRenamingId(null)
      setRenameValue('')
    } catch (err) {
      setError(
        err instanceof JournalOrganizationError ? err.message : 'Could not rename category.',
      )
    }
  }

  const handleSaveTemplate = async () => {
    setError(null)
    try {
      await saveJournalTemplate({
        profileId,
        templateId: editingTemplateId ?? undefined,
        name: tplName,
        defaultTitle: tplTitle,
        defaultDescription: tplDesc,
        defaultNotes: tplNotes,
        defaultCategory: tplCategory || undefined,
      })
      setEditingTemplateId(null)
      setTplName('')
      setTplTitle('')
      setTplDesc('')
      setTplNotes('')
      setTplCategory('')
    } catch (err) {
      setError(
        err instanceof JournalOrganizationError ? err.message : 'Could not save template.',
      )
    }
  }

  const startEditTemplate = (tpl: JournalTemplate) => {
    setEditingTemplateId(tpl.id)
    setTplName(tpl.name)
    setTplTitle(tpl.defaultTitle)
    setTplDesc(tpl.defaultDescription)
    setTplNotes(tpl.defaultNotes)
    setTplCategory(tpl.defaultCategory ?? '')
    setError(null)
  }

  return (
    <DialogShell
      open={open}
      size="wide"
      title="Categories & Templates"
      description="Organize journal entries with custom categories and reusable writing templates. Templates never create journal records automatically."
      onClose={onClose}
    >
      <div className="manual-dialog">
        <div className="prediction-mode-toggle" role="tablist" aria-label="Journal organization">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'categories'}
            className={tab === 'categories' ? 'report-tab report-tab--active' : 'report-tab'}
            onClick={() => {
              setTab('categories')
              setError(null)
            }}
          >
            <Tag aria-hidden="true" /> Categories
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'templates'}
            className={tab === 'templates' ? 'report-tab report-tab--active' : 'report-tab'}
            onClick={() => {
              setTab('templates')
              setError(null)
            }}
          >
            <FilePlus2 aria-hidden="true" /> Templates ({templates.length})
          </button>
        </div>

        {error && (
          <div className="form-error" role="alert">
            <AlertTriangle aria-hidden="true" />
            <p>{error}</p>
          </div>
        )}

        {tab === 'categories' && (
          <div className="org-section">
            <div className="org-add-row">
              <input
                type="text"
                maxLength={50}
                placeholder="New custom category name"
                value={newCategoryName}
                onChange={(e) => setNewCategoryName(e.target.value)}
                aria-label="New custom category name"
              />
              <Button onClick={handleAddCategory}>
                <Plus aria-hidden="true" /> Add
              </Button>
            </div>
            <p className="field__support">
              Starter suggestions (Development, Testing &amp; Debugging, Documentation, Research,
              Meetings, System Maintenance, Administrative Tasks, Other) are always available unless
              archived.
            </p>

            {categories.length === 0 ? (
              <p className="detail-dialog__muted">
                No custom categories yet. Add one above or use the starter suggestions in the editor.
              </p>
            ) : (
              <ul className="org-list">
                {categories.map((cat) => (
                  <li key={cat.id} className="org-list__item">
                    {renamingId === cat.id ? (
                      <div className="org-add-row">
                        <input
                          type="text"
                          maxLength={50}
                          value={renameValue}
                          onChange={(e) => setRenameValue(e.target.value)}
                          aria-label="Rename category"
                        />
                        <Button onClick={() => void handleRenameCategory(cat.id)}>Save</Button>
                        <Button variant="quiet" onClick={() => setRenamingId(null)}>
                          Cancel
                        </Button>
                      </div>
                    ) : (
                      <>
                        <span>
                          <strong>{cat.name}</strong>
                          {cat.archived && (
                            <span className="history-badge history-badge--neutral">Archived</span>
                          )}
                        </span>
                        <div className="history-row-actions">
                          <Button
                            variant="quiet"
                            onClick={() => {
                              setRenamingId(cat.id)
                              setRenameValue(cat.name)
                            }}
                          >
                            <Pencil aria-hidden="true" /> Rename
                          </Button>
                          {!cat.archived && (
                            <Button
                              variant="quiet"
                              onClick={() =>
                                void deleteOrArchiveJournalCategory(cat.id, profileId, 'archive')
                              }
                            >
                              <Archive aria-hidden="true" /> Archive
                            </Button>
                          )}
                          <Button
                            variant="quiet"
                            className="button--delete"
                            onClick={() =>
                              void deleteOrArchiveJournalCategory(cat.id, profileId, 'uncategorize')
                            }
                            aria-label={`Delete category ${cat.name} and uncategorize entries`}
                          >
                            <Trash2 aria-hidden="true" /> Remove
                          </Button>
                        </div>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {tab === 'templates' && (
          <div className="org-section">
            <div className="manual-form-grid">
              <div className="field">
                <label htmlFor="tpl-name">Template name</label>
                <input
                  id="tpl-name"
                  type="text"
                  maxLength={80}
                  placeholder="e.g., System Development"
                  value={tplName}
                  onChange={(e) => setTplName(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="tpl-cat">Default category (optional)</label>
                <select
                  id="tpl-cat"
                  value={tplCategory}
                  onChange={(e) => setTplCategory(e.target.value)}
                >
                  <option value="">Uncategorized</option>
                  {availableNames.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="field field--full">
              <label htmlFor="tpl-title">Suggested title</label>
              <input
                id="tpl-title"
                type="text"
                maxLength={120}
                placeholder="e.g., Development Activities"
                value={tplTitle}
                onChange={(e) => setTplTitle(e.target.value)}
              />
            </div>
            <div className="field field--full">
              <label htmlFor="tpl-desc">Suggested description</label>
              <textarea
                id="tpl-desc"
                rows={2}
                placeholder="Reusable summary prompt..."
                value={tplDesc}
                onChange={(e) => setTplDesc(e.target.value)}
              />
            </div>
            <div className="field field--full">
              <label htmlFor="tpl-notes">Suggested notes (optional)</label>
              <input
                id="tpl-notes"
                type="text"
                placeholder="Optional default notes..."
                value={tplNotes}
                onChange={(e) => setTplNotes(e.target.value)}
              />
            </div>
            <div className="dialog-choice-actions">
              {editingTemplateId && (
                <Button
                  variant="quiet"
                  onClick={() => {
                    setEditingTemplateId(null)
                    setTplName('')
                    setTplTitle('')
                    setTplDesc('')
                    setTplNotes('')
                    setTplCategory('')
                  }}
                >
                  Cancel edit
                </Button>
              )}
              <Button onClick={handleSaveTemplate}>
                <Plus aria-hidden="true" /> {editingTemplateId ? 'Update template' : 'Save template'}
              </Button>
            </div>

            {templates.length > 0 && (
              <ul className="org-list">
                {templates.map((tpl) => (
                  <li key={tpl.id} className="org-list__item">
                    <div>
                      <strong>{tpl.name}</strong>
                      {tpl.defaultCategory && (
                        <span className="history-badge history-badge--neutral">
                          {tpl.defaultCategory}
                        </span>
                      )}
                    </div>
                    <div className="history-row-actions">
                      <Button variant="quiet" onClick={() => startEditTemplate(tpl)}>
                        <Pencil aria-hidden="true" /> Edit
                      </Button>
                      <Button
                        variant="quiet"
                        className="button--delete"
                        onClick={() => void deleteJournalTemplate(tpl.id, profileId)}
                      >
                        <Trash2 aria-hidden="true" /> Delete
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        <div className="dialog-choice-actions">
          <Button variant="secondary" onClick={onClose}>
            Done
          </Button>
        </div>
      </div>
    </DialogShell>
  )
}
