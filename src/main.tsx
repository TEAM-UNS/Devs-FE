import { StrictMode } from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'
import { hydrate, type DehydratedState } from '@tanstack/react-query'
// Pretendard 가변 폰트 자체호스팅 (외부 CDN 요청 없이 Vite가 번들)
// TODO(perf): 전체 가변폰트(~2MB) → dynamic-subset으로 교체해 초기 로딩 최적화
//   (import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css')
import 'pretendard/dist/web/variable/pretendardvariable.css'
import './index.css'
import { App } from '@/app/App'
import { queryClient } from '@/app/providers/queryClient'
import {
  initSentry,
  reportRecoverableError,
  reportRenderError,
} from '@/app/observability/sentry'
import { reportWebVitals } from '@/app/observability/reportWebVitals'
import { identifyUser, initAmplitude, markAppStarted } from '@/shared/analytics'

// 여기까지 왔으면 기본 코드는 다 받았다. 이후 이탈은 페이지 코드·첫 화면을 기다리다 나간 것
markAppStarted()

// 개발 환경에서만 why-did-you-render를 로드해 리렌더 원인을 콘솔에 출력.
// 동적 import이므로 프로덕션 번들에는 포함되지 않으며, React를 패치해야 하므로
// 첫 렌더 이전에 await 한다.
if (import.meta.env.DEV) {
  await import('@/app/observability/wdyr')
}

initSentry()
initAmplitude()
// 이미 로그인된 채로 앱을 열었으면 그 사람으로 이어서 센다
identifyUser()

declare global {
  interface Window {
    /** 빌드 때 미리 채운 조회 결과 (scripts/prerender.mjs) */
    __PRERENDER_STATE__?: DehydratedState
  }
}

const rootElement = document.getElementById('root')!
const options = {
  onCaughtError: reportRenderError,
  onUncaughtError: reportRenderError,
}
const app = (
  <StrictMode>
    <App />
  </StrictMode>
)

// 미리 그린 HTML은 그 경로에서만 이어받는다. 없는 경로는 Pages가 랜딩(index.html)을 주므로 그때는 새로 그린다
const normalize = (path: string) => path.replace(/(.)\/$/, '$1')
const prerendered =
  rootElement.dataset.prerendered === normalize(location.pathname)

if (prerendered) {
  // 미리 그린 데이터로 첫 렌더를 HTML과 같게 맞춘다. 빌드 시각 데이터라 곧바로 최신 값을 다시 불러온다
  if (window.__PRERENDER_STATE__) {
    hydrate(queryClient, window.__PRERENDER_STATE__)
  }
  hydrateRoot(rootElement, app, {
    ...options,
    onRecoverableError: reportRecoverableError,
  })
} else {
  createRoot(rootElement, options).render(app)
}

// Core Web Vitals 수집 시작 (LCP/CLS/INP)
reportWebVitals()
