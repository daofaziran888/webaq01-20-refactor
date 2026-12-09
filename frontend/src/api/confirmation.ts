import { moduleMeta, runAction } from '@/api/local-service'
import { createHandoverOnAlertConfirm } from '@/domain/alert'
import { dispatchWaterAlert } from '@/domain/water'
import type { EntryRow } from '@/data/types'
import {
  acceptConfirmation,
  confirmationVersion,
  noteConfirmation,
  allConfirmations,
  latestConfirmationForRow,
  settleConfirmation,
  type ConfirmationReceipt,
} from '@/data/confirmations'
import { listRows } from '@/data/local-store'

/**
 * 监测员确认操作的办理登记。
 *
 * 点下确认后先按原单号登记这笔操作，再落库并同步跨模块结果（低氧→超标报警、报警→交班待办）。
 * 页面还没来得及显示结果就切走时，登记先保持「已受理」；下次打开该模块会继续补办，
 * 不会把尚未真正生效的记录写成已交班。原单号重复提交只生效一次。
 *
 * 整个确认流程同步完成并写入 localStorage，点击后即使马上切换页面也不会丢；
 * 只有真正落库成功的水质低氧确认才会派发超标报警。
 */

export type ConfirmationOutcome = {
  ok: boolean
  repeated: boolean
  message: string
  note: string
  receipt: ConfirmationReceipt | null
}

/** 需要走确认登记的模块动作（低氧判定、报警转交班）。 */
export function isConfirmationAction(moduleKey: string, action: string): boolean {
  return (moduleKey === 'water' && action === '提交确认') || (moduleKey === 'alert' && action === '发出报警')
}

function confirmationLabel(moduleKey: string, action: string): string {
  return `${moduleMeta(moduleKey).name} ${action}`
}

function applyFollowUp(
  moduleKey: string,
  action: string,
  row: EntryRow,
): { note: string; alertId?: number; handoverId?: number } {
  if (moduleKey === 'water' && action === '提交确认') {
    // 取落库后的记录做判定；同一水质记录只会派发一次报警。
    const water = listRows('water').find((item) => Number(item.id) === Number(row.id)) ?? row
    const { alert, created } = dispatchWaterAlert(water)
    if (!alert) return { note: '' }
    // 已派发过的报警只做关联，不重复派发。
    return {
      note: created ? `自动生成超标报警 #${alert.id}` : `超标报警 #${alert.id} 已存在，本次不重复派发`,
      alertId: Number(alert.id),
    }
  }
  if (moduleKey === 'alert' && action === '发出报警') {
    // 只有报警已经真正确认，才生成班次交班待办。
    const alertRow = listRows('alert').find((item) => Number(item.id) === Number(row.id)) ?? row
    const todo = createHandoverOnAlertConfirm(alertRow)
    return todo ? { note: `已生成交班待办 #${todo.id}`, handoverId: Number(todo.id) } : { note: '' }
  }
  return { note: '' }
}

function settleApplied(
  moduleKey: string,
  id: number,
  action: string,
  note: string,
  extras: { alertId?: number; handoverId?: number },
): ConfirmationReceipt {
  return settleConfirmation(moduleKey, id, action, confirmationLabel(moduleKey, action), 'applied', note, extras)
}

/**
 * 执行一次确认类操作：先受理，再落库，最后同步业务结果。
 * 落库与派发都是同步写入，页面切走也不会中断；
 * 万一受理后没来得及落库（如进程被强制刷新），下次进入模块会继续补办。
 * 只要本单号已经生效过，就不会重复派发。
 */
export function performConfirmation(
  moduleKey: string,
  id: number,
  action: string,
  row: EntryRow,
): ConfirmationOutcome {
  const label = confirmationLabel(moduleKey, action)
  const existing = latestConfirmationForRow(moduleKey, id)
  if (existing && existing.state === 'applied' && existing.action === action) {
    return {
      ok: true,
      repeated: true,
      message: '这笔确认已生效，同一单号不重复提交',
      note: existing.note,
      receipt: existing,
    }
  }

  const result = runAction(moduleKey, id, action)
  if (!result.ok && !result.repeated) {
    noteConfirmation(moduleKey, id, action, label, `${result.message}；请回到原记录继续提交`)
    return { ok: false, repeated: false, message: result.message, note: '', receipt: null }
  }

  if (result.repeated) {
    // 记录已到目标状态：不再落库，但仍要补齐此前未完成的业务派发（各派发均按单号去重）。
    const followUp = applyFollowUp(moduleKey, action, result.row ?? row)
    const applied = settleApplied(moduleKey, id, action, followUp.note || '这笔确认已生效，同一单号不重复提交', followUp)
    return { ok: true, repeated: true, message: '这笔确认已生效', note: applied.note, receipt: applied }
  }

  const followUp = applyFollowUp(moduleKey, action, result.row ?? row)
  const applied = settleApplied(moduleKey, id, action, followUp.note || result.message, followUp)
  return { ok: true, repeated: false, message: result.message, note: applied.note, receipt: applied }
}

/** 补办此前受理但未办结的确认；返回仍需要继续提交的单据。 */
export function resumePending(moduleKey: string): ConfirmationReceipt[] {
  const stillPending: ConfirmationReceipt[] = []
  for (const receipt of allConfirmations()) {
    if (receipt.moduleKey !== moduleKey || receipt.state !== 'accepted') continue
    const row = listRows(moduleKey).find((item) => Number(item.id) === receipt.id)
    if (!row) {
      settleConfirmation(moduleKey, receipt.id, receipt.action, receipt.label, 'rejected', '原记录已不存在，无法继续提交')
      continue
    }
    // 补办时以落库后的记录为准；重复提交不会重复派发。
    const result = runAction(moduleKey, receipt.id, receipt.action)
    if (!result.ok && !result.repeated) {
      stillPending.push(
        noteConfirmation(moduleKey, receipt.id, receipt.action, receipt.label, `补办未成功：${result.message}；请回到原记录继续提交`),
      )
      continue
    }
    const currentRow = result.row ?? (listRows(moduleKey).find((item) => Number(item.id) === receipt.id) ?? row)
    // 即便记录已在目标状态，也补齐业务派发（水质报警、报警交班都按原单号去重）。
    const followUp = applyFollowUp(moduleKey, receipt.action, currentRow)
    settleApplied(moduleKey, receipt.id, receipt.action, followUp.note || result.message, followUp)
  }
  return stillPending
}

export function pendingForModule(moduleKey: string): ConfirmationReceipt[] {
  return allConfirmations().filter((receipt) => receipt.moduleKey === moduleKey && receipt.state === 'accepted')
}

/** 针对单条记录的最新确认结果（用于在原记录上显示实际确认与需继续提交的说明）。 */
export function confirmationForRow(moduleKey: string, id: number): ConfirmationReceipt | null {
  void confirmationVersion.value
  return latestConfirmationForRow(moduleKey, id)
}

export function confirmationsSnapshot(): ConfirmationReceipt[] {
  return allConfirmations()
}
