import { database } from '../database/database'
import type { EntityId, JournalCategory, JournalTemplate } from '../types/domain'

export const STARTER_JOURNAL_CATEGORIES = [
  'Development',
  'Testing & Debugging',
  'Documentation',
  'Research',
  'Meetings',
  'System Maintenance',
  'Administrative Tasks',
  'Other',
] as const

export const MAX_CATEGORY_NAME_LENGTH = 50
export const MAX_TEMPLATE_NAME_LENGTH = 80

export class JournalOrganizationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'JournalOrganizationError'
  }
}

export async function listJournalCategories(profileId: EntityId): Promise<JournalCategory[]> {
  const rows = await database.journalCategories.where('profileId').equals(profileId).toArray()
  return rows.sort((a, b) => a.name.localeCompare(b.name))
}

export function getAvailableCategoryNames(customCategories: JournalCategory[]): string[] {
  const archivedLower = new Set(
    customCategories.filter((c) => c.archived).map((c) => c.name.toLowerCase()),
  )
  const names: string[] = []
  const seen = new Set<string>()

  for (const cat of customCategories) {
    if (cat.archived) continue
    const key = cat.name.toLowerCase()
    if (!seen.has(key)) {
      seen.add(key)
      names.push(cat.name)
    }
  }
  for (const starter of STARTER_JOURNAL_CATEGORIES) {
    const key = starter.toLowerCase()
    if (!seen.has(key) && !archivedLower.has(key)) {
      seen.add(key)
      names.push(starter)
    }
  }
  return names
}

export async function createJournalCategory(
  profileId: EntityId,
  rawName: string,
): Promise<JournalCategory> {
  const name = rawName.trim()
  if (!name) throw new JournalOrganizationError('Enter a category name.')
  if (name.length > MAX_CATEGORY_NAME_LENGTH) {
    throw new JournalOrganizationError(
      `Category name must be ${MAX_CATEGORY_NAME_LENGTH} characters or fewer.`,
    )
  }

  return database.transaction('rw', database.journalCategories, async () => {
    const existing = await database.journalCategories
      .where('profileId')
      .equals(profileId)
      .toArray()
    const duplicate = existing.find((c) => c.name.toLowerCase() === name.toLowerCase())
    if (duplicate) {
      if (duplicate.archived) {
        const restored: JournalCategory = {
          ...duplicate,
          name,
          archived: false,
          updatedAt: new Date().toISOString(),
        }
        await database.journalCategories.put(restored)
        return restored
      }
      throw new JournalOrganizationError('A category with this name already exists.')
    }

    const now = new Date().toISOString()
    const category: JournalCategory = {
      id: crypto.randomUUID(),
      profileId,
      name,
      archived: false,
      createdAt: now,
      updatedAt: now,
    }
    await database.journalCategories.add(category)
    return category
  })
}

export async function renameJournalCategory(
  categoryId: EntityId,
  profileId: EntityId,
  rawNewName: string,
): Promise<JournalCategory> {
  const newName = rawNewName.trim()
  if (!newName) throw new JournalOrganizationError('Enter a new category name.')
  if (newName.length > MAX_CATEGORY_NAME_LENGTH) {
    throw new JournalOrganizationError(
      `Category name must be ${MAX_CATEGORY_NAME_LENGTH} characters or fewer.`,
    )
  }

  return database.transaction(
    'rw',
    database.journalCategories,
    database.activityLogs,
    database.journalTemplates,
    async () => {
      const target = await database.journalCategories.get(categoryId)
      if (!target || target.profileId !== profileId) {
        throw new JournalOrganizationError('Category not found.')
      }

      const all = await database.journalCategories.where('profileId').equals(profileId).toArray()
      if (
        all.some(
          (c) => c.id !== categoryId && c.name.toLowerCase() === newName.toLowerCase(),
        )
      ) {
        throw new JournalOrganizationError('Another category already uses this name.')
      }

      const oldName = target.name
      const updated: JournalCategory = {
        ...target,
        name: newName,
        updatedAt: new Date().toISOString(),
      }
      await database.journalCategories.put(updated)

      // Update referencing journal entries & templates cleanly without modifying attendance.
      const logs = await database.activityLogs
        .where('profileId')
        .equals(profileId)
        .filter((log) => log.category === oldName)
        .toArray()
      for (const log of logs) {
        await database.activityLogs.update(log.id, { category: newName })
      }

      const templates = await database.journalTemplates
        .where('profileId')
        .equals(profileId)
        .filter((tpl) => tpl.defaultCategory === oldName)
        .toArray()
      for (const tpl of templates) {
        await database.journalTemplates.update(tpl.id, { defaultCategory: newName })
      }

      return updated
    },
  )
}

export async function deleteOrArchiveJournalCategory(
  categoryId: EntityId,
  profileId: EntityId,
  mode: 'archive' | 'uncategorize',
): Promise<void> {
  await database.transaction(
    'rw',
    database.journalCategories,
    database.activityLogs,
    database.journalTemplates,
    async () => {
      const target = await database.journalCategories.get(categoryId)
      if (!target || target.profileId !== profileId) return

      if (mode === 'archive') {
        await database.journalCategories.update(categoryId, {
          archived: true,
          updatedAt: new Date().toISOString(),
        })
        return
      }

      // Uncategorize referencing entries safely rather than deleting them.
      const logs = await database.activityLogs
        .where('profileId')
        .equals(profileId)
        .filter((log) => log.category === target.name)
        .toArray()
      for (const log of logs) {
        await database.activityLogs.update(log.id, { category: undefined })
      }

      const templates = await database.journalTemplates
        .where('profileId')
        .equals(profileId)
        .filter((tpl) => tpl.defaultCategory === target.name)
        .toArray()
      for (const tpl of templates) {
        await database.journalTemplates.update(tpl.id, { defaultCategory: undefined })
      }

      await database.journalCategories.delete(categoryId)
    },
  )
}

export async function listJournalTemplates(profileId: EntityId): Promise<JournalTemplate[]> {
  const rows = await database.journalTemplates.where('profileId').equals(profileId).toArray()
  return rows.sort((a, b) => a.name.localeCompare(b.name))
}

export interface SaveJournalTemplateInput {
  profileId: EntityId
  templateId?: EntityId
  name: string
  defaultTitle: string
  defaultDescription: string
  defaultNotes: string
  defaultCategory?: string
}

export async function saveJournalTemplate(
  input: SaveJournalTemplateInput,
): Promise<JournalTemplate> {
  const name = input.name.trim()
  if (!name) throw new JournalOrganizationError('Enter a template name.')
  if (name.length > MAX_TEMPLATE_NAME_LENGTH) {
    throw new JournalOrganizationError(
      `Template name must be ${MAX_TEMPLATE_NAME_LENGTH} characters or fewer.`,
    )
  }

  return database.transaction('rw', database.journalTemplates, async () => {
    const existing = input.templateId
      ? await database.journalTemplates.get(input.templateId)
      : undefined
    const now = new Date().toISOString()
    const record: JournalTemplate = {
      id: existing?.id ?? crypto.randomUUID(),
      profileId: input.profileId,
      name,
      defaultTitle: input.defaultTitle,
      defaultDescription: input.defaultDescription,
      defaultNotes: input.defaultNotes,
      ...(input.defaultCategory?.trim() ? { defaultCategory: input.defaultCategory.trim() } : {}),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    }
    await database.journalTemplates.put(record)
    return record
  })
}

export async function deleteJournalTemplate(
  templateId: EntityId,
  profileId: EntityId,
): Promise<boolean> {
  return database.transaction('rw', database.journalTemplates, async () => {
    const existing = await database.journalTemplates.get(templateId)
    if (!existing || existing.profileId !== profileId) return false
    await database.journalTemplates.delete(templateId)
    return true
  })
}
