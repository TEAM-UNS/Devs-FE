import type { QueryClient } from '@tanstack/react-query'
import { majorQueries } from '@/shared/api'
import { DEFAULT_FILTERS } from '../utils/filterMemory'
import { dashboardQueries } from './dashboardQueries'

/**
 * 빌드 때 대시보드 첫 화면(기본 필터)에 쓰이는 조회를 미리 채운다. 하나라도 실패하면 던진다
 *
 * 기본 필터만 넣는 이유: 검색 로봇과 처음 온 사람은 기본 필터 화면을 본다. 다른 필터는 고를 때 불러온다
 * fetchQuery로 부르는 이유: prefetchQuery는 실패를 삼켜서, 빈 화면을 미리 그린 채 배포될 수 있다
 */
export async function prefetchDashboard(client: QueryClient): Promise<void> {
  const { majorId, companySize, period } = DEFAULT_FILTERS
  await Promise.all([
    client.fetchQuery(majorQueries.list()),
    client.fetchQuery(dashboardQueries.summary()),
    client.fetchQuery(dashboardQueries.popular(majorId)),
    client.fetchQuery(dashboardQueries.companySize(companySize, majorId)),
    client.fetchQuery(dashboardQueries.rising(period, majorId)),
  ])
}
