import { SEED_ROWS } from './seed'
import type { EntryRow } from './types'

// 本地持久化：数据放在 localStorage 里，刷新、关掉再打开都还在。
const STORAGE_KEY = 'enviro-monitor-desk:entries'

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function readStorage(): Record<string, EntryRow[]> {
  const fallback = clone(SEED_ROWS)
  if (typeof window === 'undefined' || !window.localStorage) {
    return fallback
  }
  const raw = window.localStorage.getItem(STORAGE_KEY)
  if (!raw) {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(fallback))
    return fallback
  }
  try {
    const parsed = JSON.parse(raw) as Record<string, EntryRow[]>
    return { ...fallback, ...parsed }
  } catch {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(fallback))
    return fallback
  }
}

let cache: Record<string, EntryRow[]> | null = null

export function allRows(): Record<string, EntryRow[]> {
  if (cache === null) {
    cache = readStorage()
  }
  return cache
}

export function listRows(key: string): EntryRow[] {
  return allRows()[key] ?? []
}

export function saveRows(key: string, rows: EntryRow[]): void {
  const next = { ...allRows(), [key]: rows }
  cache = next
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  }
}

export function resetRows(key: string): EntryRow[] {
  const rows = clone(SEED_ROWS[key] ?? [])
  saveRows(key, rows)
  return rows
}

export function storageKey(): string {
  return STORAGE_KEY
}

// === 概览统计（不依赖模块元数据与领域规则的轻量入口） ===

export type OverviewTotals = {
  moduleCount: number
  created: number
  pending: number
  abnormal: number
  rows: Array<{ created: number; pending: number; abnormal: number }>
}

function summarizeRows(entries: EntryRow[]): { created: number; pending: number; abnormal: number } {
  let pending = 0
  let abnormal = 0
  for (const row of entries) {
    if (row.pending) pending++
    if (row.abnormal) abnormal++
  }
  return { created: entries.length, pending, abnormal }
}

/** 按模块顺序汇总登记量与待处理/异常量，只需要数据层本身即可计算。 */
export function summarizeOverview(moduleKeys: readonly string[]): OverviewTotals {
  const data = allRows()
  const rows = moduleKeys.map((key) => summarizeRows(data[key] ?? []))
  return {
    moduleCount: moduleKeys.length,
    created: rows.reduce((sum, item) => sum + item.created, 0),
    pending: rows.reduce((sum, item) => sum + item.pending, 0),
    abnormal: rows.reduce((sum, item) => sum + item.abnormal, 0),
    rows,
  }
}
