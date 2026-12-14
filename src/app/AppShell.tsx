import type { ReactNode } from 'react'
import type { QueryClient } from '@tanstack/react-query'
import { ToastViewport } from '@/shared/components/ToastViewport'
import { AppProviders } from './providers/AppProviders'
import { useApplyTheme } from './theme/useApplyTheme'

interface AppShellProps {
  /** 라우터. 브라우저는 RouterProvider, 빌드 때 미리 그리는 쪽은 StaticRouterProvider */
  children: ReactNode
  client?: QueryClient
}

/**
 * 라우터를 뺀 앱 뼈대. 미리 그린 HTML과 브라우저의 첫 렌더가 같은 트리여야 하이드레이션이 맞아서
 * 브라우저 진입점과 빌드용 진입점(entry-server)이 함께 쓴다
 */
export function AppShell({ children, client }: AppShellProps) {
  // 전역 테마 상태를 <html> class에 동기화 (다크/라이트 적용)
  useApplyTheme()

  return (
    <AppProviders client={client}>
      {children}
      {/* 인증 화면과 앱 화면이 레이아웃을 공유하지 않아, 공통 조상인 여기에 둔다. */}
      <ToastViewport />
    </AppProviders>
  )
}
