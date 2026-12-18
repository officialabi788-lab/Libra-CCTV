import { openDB, type IDBPDatabase } from 'idb'
import type { GalleryItem, LogEntry } from './types'

const DB_NAME = 'libra-teck-vision'
const DB_VERSION = 1

let dbPromise: Promise<IDBPDatabase> | null = null

function db() {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(database) {
        if (!database.objectStoreNames.contains('gallery')) database.createObjectStore('gallery', { keyPath: 'id' })
        if (!database.objectStoreNames.contains('logs')) database.createObjectStore('logs', { keyPath: 'id' })
        if (!database.objectStoreNames.contains('settings')) database.createObjectStore('settings', { keyPath: 'key' })
      }
    })
  }
  return dbPromise
}

export async function saveMedia(item: GalleryItem): Promise<void> {
  const d = await db()
  await d.put('gallery', item)
}

export async function listMedia(): Promise<GalleryItem[]> {
  const d = await db()
  const all = await d.getAll('gallery') as GalleryItem[]
  return all.sort((a, b) => b.createdAt - a.createdAt)
}

export async function deleteMedia(id: string): Promise<void> {
  const d = await db()
  await d.delete('gallery', id)
}

export async function appendLogs(entries: LogEntry[]): Promise<void> {
  if (!entries.length) return
  const d = await db()
  const tx = d.transaction('logs', 'readwrite')
  for (const e of entries) await tx.store.put(e)
  await tx.done
  // Keep the log bounded
  const all = await d.getAll('logs') as LogEntry[]
  if (all.length > 500) {
    const old = all.sort((a, b) => a.id - b.id).slice(0, all.length - 500)
    const cleanup = d.transaction('logs', 'readwrite')
    for (const e of old) await cleanup.store.delete(e.id)
    await cleanup.done
  }
}

export async function getLogs(): Promise<LogEntry[]> {
  const d = await db()
  const all = await d.getAll('logs') as LogEntry[]
  return all.sort((a, b) => a.id - b.id)
}

export async function clearLogs(): Promise<void> {
  const d = await db()
  await d.clear('logs')
}

export async function saveSetting(key: string, value: unknown): Promise<void> {
  const d = await db()
  await d.put('settings', { key, value })
}

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  try {
    const d = await db()
    const row = await d.get('settings', key) as { key: string; value: T } | undefined
    return row ? row.value : fallback
  } catch {
    return fallback
  }
}
