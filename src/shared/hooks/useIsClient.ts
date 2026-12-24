import { useSyncExternalStore } from 'react'

const subscribe = () => () => {}

/**
 * 브라우저에서 화면을 이어받았는지. 빌드 때와 하이드레이션 첫 렌더는 false, 그 뒤로는 true
 * localStorage처럼 빌드 때 없는 값은 true가 된 뒤에 읽어야 미리 그린 HTML과 첫 렌더가 같다
 */
export function useIsClient(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  )
}
