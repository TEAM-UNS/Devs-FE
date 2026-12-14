import type { ReactNode } from 'react'
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query'
import { queryClient as appQueryClient } from './queryClient'

interface AppProvidersProps {
  children: ReactNode
  /** 빌드 때 미리 그리는 쪽은 페이지마다 새 캐시를 넘긴다. 앱은 전역 하나를 쓴다 */
  client?: QueryClient
}

/** 전역 Provider를 한 곳에서 조합한다. (Query, 추후 Theme/Auth 등 추가 지점) */
export function AppProviders({
  children,
  client = appQueryClient,
}: AppProvidersProps) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>
}
