import { useSyncExternalStore } from 'react'
import { getAccessToken } from '@/shared/api'

// 토큰 변화를 알려 주는 이벤트가 없어 구독은 비워 둔다. 로그인·로그아웃은 화면 이동과 같이 일어나 그때 다시 읽힌다
const subscribe = () => () => {}

/**
 * 토큰이 있는지. 빌드 때 미리 그린 HTML은 비로그인 상태라, 첫 렌더는 비로그인으로 맞추고 바로 실제 값으로 바꾼다
 * 렌더 중에 localStorage를 바로 읽으면 빌드(Node)에서 터지고, 로그인한 사람은 미리 그린 HTML과 달라 하이드레이션이 어긋난다
 */
export function useLoggedIn(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => Boolean(getAccessToken()),
    () => false,
  )
}
