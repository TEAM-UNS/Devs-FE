import { prerender } from 'react-dom/static'
import { dehydrate, hydrate, type DehydratedState } from '@tanstack/react-query'
import {
  createStaticHandler,
  createStaticRouter,
  StaticRouterProvider,
  type RouteObject,
} from 'react-router-dom'
import { AppShell } from '@/app/AppShell'
import { createQueryClient } from '@/app/providers/queryClient'
import { prefetchDashboard } from '@/features/dashboard'
import { routes } from '@/router/routes'

/*
 * 빌드 때 공개 페이지를 HTML로 미리 그리는 진입점. scripts/prerender.mjs가 이 파일의 빌드 결과를 불러 쓴다
 * 브라우저 코드와 같은 라우트·앱 뼈대(AppShell)를 그대로 써서, 미리 그린 HTML과 브라우저 첫 렌더가 같아지게 한다
 */

export interface PublicPage {
  path: string
  /** 검색 결과와 링크 미리보기에 보이는 설명. 제목은 각 페이지의 PageTitle을 그대로 쓴다 */
  description: string
  /** 미리 채울 데이터. 실패하면 던진다 */
  prefetch?: (client: ReturnType<typeof createQueryClient>) => Promise<void>
}

/** 로그인 없이 보는 페이지만. 잠긴 페이지는 검색 로봇이 어차피 못 본다 */
export const PUBLIC_PAGES: PublicPage[] = [
  {
    path: '/',
    description:
      '실시간 채용공고 분석, 기업별 매칭률, AI 맞춤형 로드맵까지 한곳에서 관리하세요.',
  },
  {
    path: '/dashboard',
    description:
      '매일 모으는 IT 채용공고로 인기 기술 스택, 급상승 기술, 기업 규모별 기술 스택을 보여 줍니다.',
    prefetch: prefetchDashboard,
  },
  {
    path: '/about',
    description: 'Devs가 어떤 서비스인지 소개합니다.',
  },
  {
    path: '/privacy',
    description: 'Devs 개인정보처리방침입니다.',
  },
  {
    path: '/terms',
    description: 'Devs 이용약관입니다.',
  },
]

/**
 * 미리 그리지 않는 페이지의 경로. 이 경로들은 빈 앱 껍데기 HTML을 받아야 해서 _redirects로 따로 보낸다
 * 라우트에서 뽑아 두면 라우트를 추가해도 목록을 따로 고칠 필요가 없다
 */
export function shellPaths(): string[] {
  const publicPaths = new Set(PUBLIC_PAGES.map((page) => page.path))
  const paths: string[] = []

  const walk = (list: RouteObject[], parent: string) => {
    for (const route of list) {
      const full = route.path
        ? route.path.startsWith('/')
          ? route.path
          : `${parent.replace(/\/$/, '')}/${route.path}`
        : parent
      if (route.path && route.path !== '*' && !publicPaths.has(full)) {
        paths.push(full)
      }
      if (route.children) walk(route.children, full)
    }
  }
  walk(routes, '/')
  return paths
}

/** 페이지마다 새 캐시. 페이지끼리 데이터가 섞이지 않게 한다 */
export function createPageClient() {
  return createQueryClient()
}

/** 미리 채운 캐시를 HTML에 실을 모양으로 바꾼다 */
export function snapshotOf(
  client: ReturnType<typeof createQueryClient>,
): DehydratedState {
  return dehydrate(client)
}

/** 지난 빌드의 스냅샷을 캐시에 되살린다. API가 실패했을 때 쓴다 */
export function restoreSnapshot(
  client: ReturnType<typeof createQueryClient>,
  state: DehydratedState,
) {
  hydrate(client, state)
}

/**
 * 한 경로를 그려 #root 안에 들어갈 HTML을 돌려준다
 * react-dom/static의 prerender를 쓰는 이유: 페이지가 lazy로 나뉘어 있어, Suspense가 풀릴 때까지 기다렸다
 * 끝까지 그려야 한다. renderToString은 기다리지 않고 로딩 화면을 그린다
 */
export async function render(
  path: string,
  client: ReturnType<typeof createQueryClient>,
): Promise<string> {
  const handler = createStaticHandler(routes)
  const context = await handler.query(new Request(`http://localhost${path}`))
  if (context instanceof Response) {
    throw new Error(
      `${path}: 리다이렉트(${context.status})는 미리 그릴 수 없다`,
    )
  }
  const router = createStaticRouter(handler.dataRoutes, context)
  const page = (
    <AppShell client={client}>
      {/* 라우터 데이터 복원 스크립트는 넣지 않는다. 브라우저 RouterProvider엔 그 자리가 없어 하이드레이션이 어긋난다 */}
      <StaticRouterProvider router={router} context={context} hydrate={false} />
    </AppShell>
  )

  // React는 Suspense 안 내용이 크면(기본 약 12KB) 로딩 화면 + 숨긴 본문 + 바꿔치기 스크립트로 따로 뺀다.
  // 스트리밍에서 첫 화면을 빨리 보내려는 장치인데, 미리 그린 HTML은 한 번에 받으니 본문을 제자리에 넣는다
  const { prelude } = await prerender(page, {
    progressiveChunkSize: Number.POSITIVE_INFINITY,
  })
  return new Response(prelude).text()
}
