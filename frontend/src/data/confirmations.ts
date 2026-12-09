import { ref } from 'vue'

import { listRows, saveRows } from '@/data/local-store'
import type { EntryRow } from '@/data/types'

/**
 * 已受理但尚未办结的确认。
 *
 * 监测员点下确认后立刻离开页面时，先把这笔操作按原单号登记为「已受理」，
 * 再补做真正的落库与跨模块副作用。若这笔确认当场已经生效，就直接记为「已生效」。
 * 已生效的确认不会因离开页面而消失；用原单号重复提交只生效一次。
 *
 * 没有真正生效（仍停留在「已受理」）的记录不能写成已交班，
 * 后续会继续补办，补办后如实带上「已生效」或「未生效」的结果。
 */
export type ConfirmationState = 'accepted' | 'applied' | 'rejected'

export type ConfirmationReceipt = {
  key: string
  moduleKey: string
  id: number
  action: string
  label: string
  state: ConfirmationState
  /** 页面展示的办理说明。 */
  note: string
  /** 这次确认派发出去的超标报警。 */
  alertId?: number
  /** 这次确认生成的班次交班待办。 */
  handoverId?: number
  createdAt: number
  updatedAt: number
}

const STORAGE_KEY = 'enviro-monitor-desk:confirmations'

function readStorage(): Record<string, ConfirmationReceipt> {
  if (typeof window === 'undefined' || !window.localStorage) return {}
  const raw = window.localStorage.getItem(STORAGE_KEY)
  if (!raw) return {}
  try {
    return JSON.parse(raw) as Record<string, ConfirmationReceipt>
  } catch {
    return {}
  }
}

let cache: Record<string, ConfirmationReceipt> | null = null

/** 每次写入自增，页面据此重新渲染确认说明与待补办行。 */
export const confirmationVersion = ref(0)

function receipts(): Record<string, ConfirmationReceipt> {
  if (cache === null) cache = readStorage()
  return cache
}

function persist(): void {
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(receipts()))
  }
  confirmationVersion.value += 1
}

export function receiptKey(moduleKey: string, id: number, action: string): string {
  return `${moduleKey}:${id}:${action}`
}

export function getReceipt(moduleKey: string, id: number, action: string): ConfirmationReceipt | null {
  void confirmationVersion.value
  return receipts()[receiptKey(moduleKey, id, action)] ?? null
}

export function saveReceipt(receipt: ConfirmationReceipt): ConfirmationReceipt {
  cache = { ...receipts(), [receipt.key]: receipt }
  persist()
  return receipt
}

/** 先登记「已受理」，等待补办落库；已有生效结果的单号不再降级。 */
export function acceptConfirmation(
  moduleKey: string,
  id: number,
  action: string,
  label: string,
): ConfirmationReceipt {
  const key = receiptKey(moduleKey, id, action)
  const existing = receipts()[key]
  if (existing && existing.state !== 'accepted') return existing
  const now = Date.now()
  return saveReceipt({
    key,
    moduleKey,
    id,
    action,
    label,
    state: 'accepted',
    note: `已受理「${label}」，页面暂未显示结果；需要继续提交确认。`,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  })
}

/** 补办落库结果；已生效的结果不会被后来的调用覆盖。 */
export function settleConfirmation(
  moduleKey: string,
  id: number,
  action: string,
  label: string,
  state: Exclude<ConfirmationState, 'accepted'>,
  note: string,
  extras: Pick<ConfirmationReceipt, 'alertId' | 'handoverId'> = {},
): ConfirmationReceipt {
  const key = receiptKey(moduleKey, id, action)
  const existing = receipts()[key]
  if (existing && existing.state !== 'accepted') return existing
  const now = Date.now()
  return saveReceipt({
    key,
    moduleKey,
    id,
    action,
    label,
    state,
    note,
    alertId: extras.alertId ?? existing?.alertId,
    handoverId: extras.handoverId ?? existing?.handoverId,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  })
}

/** 保持「已受理」状态，只更新办理说明（例如补办未成功）。 */
export function noteConfirmation(
  moduleKey: string,
  id: number,
  action: string,
  label: string,
  note: string,
): ConfirmationReceipt {
  const key = receiptKey(moduleKey, id, action)
  const existing = receipts()[key]
  if (existing && existing.state !== 'accepted') return existing
  const now = Date.now()
  return saveReceipt({
    key,
    moduleKey,
    id,
    action,
    label,
    state: 'accepted',
    note,
    alertId: existing?.alertId,
    handoverId: existing?.handoverId,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  })
}

export function acceptedConfirmations(): ConfirmationReceipt[] {
  void confirmationVersion.value
  return Object.values(receipts()).filter((receipt) => receipt.state === 'accepted')
}

export function allConfirmations(): ConfirmationReceipt[] {
  void confirmationVersion.value
  return Object.values(receipts())
}

export function confirmationsForModule(moduleKey: string): ConfirmationReceipt[] {
  void confirmationVersion.value
  return Object.values(receipts()).filter((receipt) => receipt.moduleKey === moduleKey)
}

export function latestConfirmationForRow(moduleKey: string, id: number): ConfirmationReceipt | null {
  const related = confirmationsForModule(moduleKey).filter((receipt) => receipt.id === id)
  return related.length ? related[related.length - 1] : null
}

/** 记录是否已有生效的确认结果；「已受理未办结」不算。 */
export function hasAppliedConfirmation(moduleKey: string, id: number): boolean {
  return confirmationsForModule(moduleKey).some((receipt) => receipt.id === id && receipt.state === 'applied')
}

export function receiptForAlert(alertId: number): ConfirmationReceipt | null {
  return allConfirmations().find((receipt) => receipt.alertId === alertId) ?? null
}

export function receiptForHandover(handoverId: number): ConfirmationReceipt | null {
  return allConfirmations().find((receipt) => receipt.handoverId === handoverId) ?? null
}

export function rowById(moduleKey: string, id: number): EntryRow | null {
  return listRows(moduleKey).find((row) => Number(row.id) === id) ?? null
}

export function storeRow(moduleKey: string, row: EntryRow): void {
  const rows = listRows(moduleKey)
  const index = rows.findIndex((item) => Number(item.id) === Number(row.id))
  const next = index >= 0 ? rows.map((item, i) => (i === index ? row : item)) : [...rows, row]
  saveRows(moduleKey, next)
}
