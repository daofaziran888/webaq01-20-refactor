/**
 * 确认动作登记表：把「点击确认」变成可持久化的业务操作。
 *
 * 水质记录的「提交确认」会触发超标判定；这里只登记动作本身的含义，
 * 具体落库与派发由 api 层统一完成，页面切走也不会把已受理的确认丢掉。
 */
export type ConfirmationAction = {
  /** 模块键 */
  moduleKey: string
  /** 模块内动作名 */
  action: string
  /** 落库后需要同步的业务结果 */
  followUps: Array<'water-alert' | 'alert-handover'>
}

export const CONFIRMATION_ACTIONS: readonly ConfirmationAction[] = [
  {
    moduleKey: 'water',
    action: '提交确认',
    followUps: ['water-alert'],
  },
  {
    moduleKey: 'alert',
    action: '发出报警',
    followUps: ['alert-handover'],
  },
]

export function confirmationActionFor(moduleKey: string, action: string): ConfirmationAction | null {
  return CONFIRMATION_ACTIONS.find((item) => item.moduleKey === moduleKey && item.action === action) ?? null
}

export const CONFIRMATION_ACTION_NAMES = CONFIRMATION_ACTIONS.map((item) => item.action)
