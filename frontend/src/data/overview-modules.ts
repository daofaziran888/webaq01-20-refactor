/** 运营概览使用的模块清单（键与显示名），不携带工作台字段、动作等元数据。 */
export type OverviewModuleRef = { key: string; name: string }

export const OVERVIEW_MODULES: readonly OverviewModuleRef[] = [
  { key: 'station', name: '监测站点' },
  { key: 'water', name: '水质记录' },
  { key: 'noise', name: '噪声监测' },
  { key: 'air', name: '气体分析' },
  { key: 'soil', name: '土壤检测' },
  { key: 'patrol', name: '巡查路径' },
  { key: 'device', name: '监测设备' },
  { key: 'lab', name: '分析报告' },
  { key: 'photo', name: '现场照片' },
  { key: 'flow', name: '流量测定' },
  { key: 'plankton', name: '浮游生物' },
  { key: 'sediment', name: '底泥记录' },
  { key: 'alert', name: '超标报警' },
  { key: 'transfer', name: '样品流转' },
  { key: 'calibration', name: '标样核查' },
  { key: 'monthly', name: '监测月报' },
  { key: 'handover', name: '班次交班' },
  { key: 'audit', name: '数据审核' },
] as const
