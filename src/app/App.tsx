import { RouterProvider } from 'react-router-dom'
import { router } from '@/router'
import { AppShell } from './AppShell'

/** 루트 컴포넌트: 앱 뼈대에 브라우저 라우터를 연결한다. */
export function App() {
  return (
    <AppShell>
      <RouterProvider router={router} />
    </AppShell>
  )
}
