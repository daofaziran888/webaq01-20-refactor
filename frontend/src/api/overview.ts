import { summarizeOverview } from '@/data/local-store'
import { OVERVIEW_MODULES } from '@/data/overview-modules'
import type { OverviewResult } from '@/data/types'

/**
 * 运营概览的轻量统计入口：只读取本地数据层与模块名称。
 * 不引入工作台、模块字段元数据或领域规则，避免把业务脚本带进首屏。
 */
export function loadOverview(): OverviewResult {
  const totals = summarizeOverview(OVERVIEW_MODULES.map((item) => item.key))
  const modules = OVERVIEW_MODULES.map((item, index) => ({ name: item.name, ...totals.rows[index] }))
  const cards = [
    { label: '业务模块', value: totals.moduleCount },
    { label: '登记总量', value: totals.created },
    { label: '待处理', value: totals.pending },
    { label: '异常量', value: totals.abnormal },
  ]
  return { cards, modules }
}
