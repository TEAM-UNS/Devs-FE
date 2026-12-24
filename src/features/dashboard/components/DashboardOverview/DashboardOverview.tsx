import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { trackEvent } from '@/shared/analytics'
import { getAccessToken, majorLabel, majorQueries } from '@/shared/api'
import { useIsClient } from '@/shared/hooks/useIsClient'
import { dashboardQueries } from '../../api'
import {
  ALL_MAJORS_LABEL,
  COMPANY_SIZES,
  RISING_PERIODS,
} from '../../utils/dashboardLabels'
import {
  DEFAULT_FILTERS,
  type DashboardFilters,
  loadFilters,
  saveFilters,
} from '../../utils/filterMemory'
import {
  toKpiMetrics,
  toRisingChart,
  toStackBars,
  toStackRanks,
} from '../../utils/toDashboardData'
import { CompanyScaleCard } from '../CompanyScaleCard'
import { KpiCard, KpiCardSkeleton } from '../KpiCard'
import { PopularStacksCard } from '../PopularStacksCard'
import { RisingStacksCard } from '../RisingStacksCard'

// 응답이 오기 전/실패했을 때 넘길 빈 값 — 렌더마다 새로 만들지 않는다.
const NO_KPIS: ReturnType<typeof toKpiMetrics> = []
const NO_BARS: ReturnType<typeof toStackBars> = []
const NO_RANKS: ReturnType<typeof toStackRanks> = []
const NO_SERIES: ReturnType<typeof toRisingChart>['series'] = []
const NO_AXIS: string[] = []

const PERIOD_LABELS = RISING_PERIODS.map((period) => period.label)

/** 저장소가 막힌 환경(시크릿 모드 등)에서도 노출 이벤트가 깨지지 않게 로그인 여부를 읽는다 */
function isLoggedIn(): boolean {
  try {
    return Boolean(getAccessToken())
  } catch {
    return false
  }
}

/** 저장값이 기본값과 다른지 — 같으면 기억 모드여도 화면이 기본값과 같아 효과가 없다 */
function differsFromDefault(filters: DashboardFilters): boolean {
  return (
    filters.majorId !== DEFAULT_FILTERS.majorId ||
    filters.companySize !== DEFAULT_FILTERS.companySize ||
    filters.period !== DEFAULT_FILTERS.period
  )
}

/**
 * 메인페이지 본문 — KPI 카드 4장 + 차트 카드 3종.
 * 폭·간격은 Figma 1920(1396:5346)·834(2336:11058)·390(2336:13015) 프레임 기준이다.
 *
 * 필터는 이 기기에 남은 마지막 선택으로 시작한다. 없으면 기본값(docs/experiments/dashboard-filter-memory.md)
 */
export function DashboardOverview() {
  // 미리 그린 HTML은 기본 필터라, 첫 렌더는 기본값으로 맞추고 바로 저장값으로 바꾼다
  const isClient = useIsClient()
  const saved = useMemo(() => (isClient ? loadFilters() : null), [isClient])
  const start = saved ?? DEFAULT_FILTERS

  // 선택 상태를 카드가 아니라 이 조립 지점이 갖는 이유: 전공 필터가 막대뿐 아니라
  // 규모·급상승 조회까지 함께 바꾸므로, 상태가 그 카드들보다 위에 있어야 한다.
  // 값은 서버에 그대로 넘어가고, 쿼리 키에 들어가 있어 선택이 바뀌면 자동으로 다시 부른다.
  // 직접 고르기 전(null)에는 시작값을 쓴다
  const [picked, setPicked] = useState<DashboardFilters | null>(null)
  const { majorId, companySize, period } = picked ?? start

  const majors = useQuery(majorQueries.list())
  // 칩 라벨은 회원가입과 같은 전공 표기를 쓴다. '전체'는 major_id를 안 보내는 경우다.
  const majorList = majors.data?.categories ?? []
  // 기억해 둔 전공이 목록에서 사라졌으면 전체로 본다
  const activeMajorId =
    majors.isSuccess && !majorList.some((major) => major.id === majorId)
      ? undefined
      : majorId

  const summary = useQuery(dashboardQueries.summary())
  // 저장값을 읽기 전엔 쉬어, 저장값이 있는 사람이 안 쓸 기본 필터 요청을 보내지 않게 한다
  const popular = useQuery({
    ...dashboardQueries.popular(activeMajorId),
    enabled: isClient,
  })
  const companies = useQuery({
    ...dashboardQueries.companySize(companySize, activeMajorId),
    enabled: isClient,
  })
  const rising = useQuery({
    ...dashboardQueries.rising(period, activeMajorId),
    enabled: isClient,
  })

  // 어떤 값에서 시작했는지. 저장값을 읽은 뒤 한 번만 보낸다
  // wouldDiffer는 기억이 실제로 화면을 바꾼 방문인지 — 기억 기능이 얼마나 쓰이는지 본다
  // 회원만 리포트·챗봇으로 갈 수 있어 이동 비율이 로그인 여부에 크게 흔들리므로 함께 남긴다
  useEffect(() => {
    if (!isClient) return
    trackEvent('Dashboard Viewed', {
      loggedIn: isLoggedIn(),
      startMajorId: start.majorId ?? null,
      startCompanySize: start.companySize,
      startPeriod: start.period,
      hadSaved: saved !== null,
      savedMajorId: saved?.majorId ?? null,
      savedCompanySize: saved?.companySize ?? null,
      savedPeriod: saved?.period ?? null,
      wouldDiffer: saved !== null && differsFromDefault(saved),
    })
  }, [isClient, saved, start])

  // 직접 바꿀 때만 저장한다
  const changeFilter = <K extends keyof DashboardFilters>(
    filter: K,
    from: DashboardFilters[K],
    to: DashboardFilters[K],
  ) => {
    const next = { majorId: activeMajorId, companySize, period, [filter]: to }
    setPicked(next)
    saveFilters(next)
    trackEvent('Dashboard Filter Changed', {
      filter,
      from: from ?? null,
      to: to ?? null,
    })
  }

  const filters = [
    ALL_MAJORS_LABEL,
    ...majorList.map((major) => majorLabel(major.major)),
  ]
  const selected = majorList.find((major) => major.id === activeMajorId)
  const selectedFilter = selected
    ? majorLabel(selected.major)
    : ALL_MAJORS_LABEL

  const selectFilter = (label: string) => {
    const next = majorList.find(
      (major) => majorLabel(major.major) === label,
    )?.id
    if (next === activeMajorId) return
    changeFilter('majorId', activeMajorId, next)
  }

  const stepCompanySize = (direction: -1 | 1) => {
    const current = COMPANY_SIZES.findIndex(
      (size) => size.value === companySize,
    )
    // 양 끝에서 반대편으로 돌아간다 — 화살표가 비활성되는 상태를 디자인이 두지 않았다.
    const next =
      COMPANY_SIZES[
        (current + direction + COMPANY_SIZES.length) % COMPANY_SIZES.length
      ].value
    changeFilter('companySize', companySize, next)
  }

  const selectPeriod = (label: string) => {
    const found = RISING_PERIODS.find((item) => item.label === label)
    if (!found || found.value === period) return
    changeFilter('period', period, found.value)
  }

  const kpis = summary.data ? toKpiMetrics(summary.data) : NO_KPIS
  const bars = popular.data ? toStackBars(popular.data) : NO_BARS
  const ranks = companies.data ? toStackRanks(companies.data) : NO_RANKS
  const chart = rising.data ? toRisingChart(rising.data) : undefined

  const companySizeLabel =
    COMPANY_SIZES.find((size) => size.value === companySize)?.label ?? ''
  // 화살표가 양 끝에서 순환하므로 양옆에 보이는 규모도 순환한다
  const sizeIndex = COMPANY_SIZES.findIndex(
    (size) => size.value === companySize,
  )
  const neighborScale = (direction: -1 | 1) =>
    COMPANY_SIZES[
      (sizeIndex + direction + COMPANY_SIZES.length) % COMPANY_SIZES.length
    ].label
  const periodLabel =
    RISING_PERIODS.find((item) => item.value === period)?.label ?? ''

  return (
    <div className="mx-auto flex w-full max-w-[1380px] flex-col gap-6">
      {/* 모바일은 2×2, 패드부터 한 줄 */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {summary.isPending
          ? Array.from({ length: 4 }, (_, index) => (
              <KpiCardSkeleton key={index} />
            ))
          : kpis.map((kpi) => <KpiCard key={kpi.id} {...kpi} />)}
      </div>

      <PopularStacksCard
        filters={filters}
        selectedFilter={selectedFilter}
        onSelectFilter={selectFilter}
        bars={bars}
        loading={popular.isPending}
      />

      {/* 하단 두 카드 — PC는 490:866·높이 316, 패드는 반반·337, 모바일은 세로로 쌓는다
          모바일 순서(급상승 → 기업 규모)를 코드 순서로 두고, 패드부터 기업 규모를 왼쪽으로 올린다.
          화면에 보이는 순서와 읽는 순서가 어긋나는 쪽을 넓은 화면으로 둔 것 */}
      <div className="grid gap-6 md:h-[337px] md:grid-cols-2 lg:h-[316px] lg:grid-cols-[490fr_866fr]">
        <RisingStacksCard
          periods={PERIOD_LABELS}
          selectedPeriod={periodLabel}
          onSelectPeriod={selectPeriod}
          series={chart?.series ?? NO_SERIES}
          axisLabels={chart?.axisLabels ?? NO_AXIS}
          loading={rising.isPending}
        />
        <CompanyScaleCard
          className="md:order-first"
          scale={companySizeLabel}
          prevScale={neighborScale(-1)}
          nextScale={neighborScale(1)}
          ranks={ranks}
          onStep={stepCompanySize}
          loading={companies.isPending}
        />
      </div>
    </div>
  )
}
