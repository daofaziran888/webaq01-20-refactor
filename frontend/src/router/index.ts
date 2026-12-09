import { markRaw, ref, shallowRef, type Component } from 'vue'

/**
 * 轻量路由：只按路径懒加载「运营概览」或「业务工作台」两个页面块。
 * 不引入路由库，概览首屏因此不必下发整套路由代码；菜单、深链与前进后退行为保持不变。
 */

const overviewLoader = () => import('@/views/Overview.vue')
const moduleLoader = () => import('@/views/WorkbenchView.vue')

function normalize(path: string): string {
  if (!path) return '/'
  return path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path
}

function currentLocation(): string {
  return typeof window === 'undefined' ? '/' : normalize(window.location.pathname)
}

export const currentPath = ref(currentLocation())
export const currentModuleKey = ref('')
export const currentView = shallowRef<Component | null>(null)

let loadToken = 0

export async function resolveRoute(path?: string): Promise<void> {
  const target = normalize(path ?? currentLocation())
  const token = ++loadToken
  currentPath.value = target
  const isOverview = target === '/'

  const loaded = isOverview ? await overviewLoader() : await moduleLoader()
  if (token !== loadToken) return

  currentModuleKey.value = isOverview ? '' : decodeURIComponent(target.slice(1))
  currentView.value = markRaw(loaded.default)
}

export function navigate(path: string): void {
  const target = normalize(path)
  if (target === currentPath.value) return
  if (typeof window !== 'undefined') {
    window.history.pushState(null, '', target)
  }
  // 先切换页面标题与高亮，再异步加载对应页面块。
  currentPath.value = target
  currentModuleKey.value = target === '/' ? '' : decodeURIComponent(target.slice(1))
  void resolveRoute(target)
}

export function installRouter(): void {
  if (typeof window !== 'undefined') {
    window.addEventListener('popstate', () => {
      void resolveRoute()
    })
  }
  void resolveRoute()
}
