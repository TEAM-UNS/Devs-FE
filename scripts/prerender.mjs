/*
 * 공개 페이지를 HTML로 미리 그려 dist에 넣는다. `pnpm build`의 마지막 단계
 *
 * 1. 브라우저 빌드(dist)의 index.html을 틀로, 빌드용 진입점(dist-ssr/entry-server.js)으로 페이지를 그린다
 * 2. "/"는 dist/index.html, 나머지는 dist/<이름>.html에 쓴다 (Cloudflare Pages가 /about에 about.html을 준다)
 * 3. 원래 index.html(빈 껍데기)은 app-shell.html로 남기고, 미리 그리지 않는 경로를 _redirects로 그쪽에 보낸다
 *    Pages는 없는 경로를 전부 index.html로 보내는데, 그게 랜딩이 되면 /login에서도 랜딩이 먼저 보이기 때문
 * 4. 데이터를 미리 채우는 페이지는 스냅샷을 prerender-snapshots/에 남긴다. 다음 빌드 때 API가 실패하면
 *    지금 배포된 사이트에서 그걸 받아 쓴다. 그것도 안 되면 빌드를 실패시켜 지금 배포가 그대로 남게 한다
 * 5. robots.txt·sitemap.xml을 만든다. 공개 페이지 목록을 PUBLIC_PAGES 하나로 맞추려고 파일로 두지 않는다
 */
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'

// React·라우터가 개발용 검사 코드 없이 돌게 한다. 불러오기 전에 정해야 한다
process.env.NODE_ENV ??= 'production'

const root = fileURLToPath(new URL('..', import.meta.url))
const dist = `${root}dist/`
const SITE_ORIGIN = 'https://unsdevs.cloud'
const SHELL_FILE = 'app-shell.html'
const SNAPSHOT_DIR = 'prerender-snapshots'

const server = await import(
  pathToFileURL(`${root}dist-ssr/entry-server.js`).href
)
const template = await readFile(`${dist}index.html`, 'utf8')

const escapeAttr = (value) =>
  value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
// <script> 안에 넣을 JSON. 데이터에 </script>가 섞여도 태그가 닫히지 않게 < 를 바꾼다
const toScriptJson = (value) => JSON.stringify(value).replace(/</g, '\\u003c')
const nameOf = (path) => (path === '/' ? 'index' : path.slice(1))

/** React가 맨 앞에 몰아 낸 <title>·<meta>·<link>를 떼어 낸다. #root가 아니라 <head>에 있어야 한다 */
function splitHead(html) {
  const head = []
  let rest = html
  const pattern = /^(<title>[\s\S]*?<\/title>|<meta\b[^>]*>|<link\b[^>]*>)/
  for (let match = rest.match(pattern); match; match = rest.match(pattern)) {
    head.push(match[1])
    rest = rest.slice(match[1].length)
  }
  return { head, body: rest }
}

/**
 * 지금 배포된 사이트 주소. Cloudflare Pages가 빌드 때 주는 이 배포의 주소(CF_PAGES_URL,
 * https://<해시>.<프로젝트>.pages.dev)에서 앞자리를 떼면 그 프로젝트의 운영 배포 주소가 된다
 * 운영·스테이지 프로젝트가 각자 자기 배포를 보게 되어 환경변수를 따로 둘 필요가 없다
 * 다른 곳을 봐야 하면 PRERENDER_SNAPSHOT_ORIGIN으로 덮어쓴다
 */
function deployedOrigin() {
  if (process.env.PRERENDER_SNAPSHOT_ORIGIN) {
    return process.env.PRERENDER_SNAPSHOT_ORIGIN
  }
  const deployment = process.env.CF_PAGES_URL
  if (!deployment) return null
  const host = new URL(deployment).hostname
  return `https://${host.slice(host.indexOf('.') + 1)}`
}

/** 지금 배포된 사이트에서 지난 스냅샷을 받는다 */
async function loadPreviousSnapshot(name) {
  const origin = deployedOrigin()
  if (!origin) {
    throw new Error('배포 주소를 몰라 지난 스냅샷을 받을 수 없다 (로컬 빌드)')
  }
  const response = await fetch(`${origin}/${SNAPSHOT_DIR}/${name}.json`)
  // 아직 스냅샷이 없는 배포는 Pages가 없는 경로를 index.html로 주어 200 + HTML이 온다
  const type = response.headers.get('content-type') ?? ''
  if (!response.ok || !type.includes('json')) {
    throw new Error(`지난 스냅샷이 없다 (${response.status} ${type})`)
  }
  return response.json()
}

async function prepareData(page, client) {
  if (!page.prefetch) return null
  // CI는 진짜 API가 없고 E2E가 브라우저 요청을 가로채 응답한다. 데이터 없이 그려 브라우저가 불러오게 둔다
  if (process.env.PRERENDER_WITHOUT_DATA) {
    console.log(
      `[prerender] ${page.path} 데이터 없이 그린다 (PRERENDER_WITHOUT_DATA)`,
    )
    return null
  }
  const name = nameOf(page.path)
  try {
    await page.prefetch(client)
  } catch (error) {
    console.warn(
      `[prerender] ${page.path} 데이터 조회 실패, 지난 스냅샷을 쓴다:`,
      error.message,
    )
    // 여기서도 실패하면 던져서 빌드를 멈춘다
    server.restoreSnapshot(client, await loadPreviousSnapshot(name))
  }
  const state = server.snapshotOf(client)
  await mkdir(`${dist}${SNAPSHOT_DIR}`, { recursive: true })
  await writeFile(`${dist}${SNAPSHOT_DIR}/${name}.json`, JSON.stringify(state))
  return state
}

function fillTemplate(page, rendered, state) {
  const { head, body } = splitHead(rendered)
  const titleTag = head.find((tag) => tag.startsWith('<title>'))
  const title = titleTag?.replace(/<\/?title>/g, '') ?? 'Devs'
  const extraHead = head.filter((tag) => tag !== titleTag).join('')
  const url = `${SITE_ORIGIN}${page.path === '/' ? '/' : page.path}`
  const description = escapeAttr(page.description)

  let html = template
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${title}</title>`)
    .replace(
      /(<meta\s+name="description"\s+content=")[^"]*(")/,
      `$1${description}$2`,
    )
    .replace(
      /(<meta\s+property="og:description"\s+content=")[^"]*(")/,
      `$1${description}$2`,
    )
    .replace(/(<meta property="og:url" content=")[^"]*(")/, `$1${url}$2`)
    .replace(
      '</head>',
      `<link rel="canonical" href="${url}" />${extraHead}</head>`,
    )
  // 랜딩의 og:title은 페이지 제목보다 긴 소개 문구를 그대로 둔다
  if (page.path !== '/') {
    html = html.replace(
      /(<meta property="og:title" content=")[^"]*(")/,
      `$1${escapeAttr(title)}$2`,
    )
  }

  const stateScript = state
    ? `<script>window.__PRERENDER_STATE__=${toScriptJson(state)}</script>`
    : ''
  const rootPattern = /<div id="root">[\s\S]*<\/div>(\s*<\/body>)/
  if (!rootPattern.test(html))
    throw new Error('index.html에서 #root를 찾지 못했다')
  // 함수로 넘기는 이유: 본문에 $& 같은 글자가 있으면 문자열 치환이 특수 문자로 읽는다
  return html.replace(
    rootPattern,
    (_, bodyEnd) =>
      `<div id="root" data-prerendered="${page.path}">${body}</div>${stateScript}${bodyEnd}`,
  )
}

await copyFile(`${dist}index.html`, `${dist}${SHELL_FILE}`)

for (const page of server.PUBLIC_PAGES) {
  const client = server.createPageClient()
  const state = await prepareData(page, client)
  const rendered = await server.render(page.path, client)
  await writeFile(
    `${dist}${nameOf(page.path)}.html`,
    fillTemplate(page, rendered, state),
  )
  console.log(`[prerender] ${page.path} → ${nameOf(page.path)}.html`)
}

// 확장자 없이 보내는 이유: Pages는 app-shell.html 요청을 /app-shell로 다시 보내서(308) 한 번 더 왕복한다
const shellTarget = `/${SHELL_FILE.replace(/\.html$/, '')}`
const redirects = server
  .shellPaths()
  .map((path) => `${path} ${shellTarget} 200`)
  .join('\n')
await writeFile(`${dist}_redirects`, `${redirects}\n`)
console.log(
  `[prerender] _redirects ${server.shellPaths().length}개 경로 → ${shellTarget}`,
)

// 운영(main 브랜치 빌드)만 색인을 허용한다. 스테이지·미리보기 주소가 검색 결과에 섞이지 않게 한다
const indexable = process.env.CF_PAGES_BRANCH === 'main'
const robots = indexable
  ? `User-agent: *\nAllow: /\n\nSitemap: ${SITE_ORIGIN}/sitemap.xml\n`
  : 'User-agent: *\nDisallow: /\n'
await writeFile(`${dist}robots.txt`, robots)

// lastmod는 빌드마다 데이터가 바뀌는 페이지에만 단다. 나머지는 정확한 날짜가 없어 비워 둔다
const today = new Date().toISOString().slice(0, 10)
const urls = server.PUBLIC_PAGES.map((page) => {
  const lastmod = page.prefetch ? `<lastmod>${today}</lastmod>` : ''
  return `  <url><loc>${SITE_ORIGIN}${page.path}</loc>${lastmod}</url>`
}).join('\n')
await writeFile(
  `${dist}sitemap.xml`,
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`,
)
console.log(
  `[prerender] robots.txt (${indexable ? '색인 허용' : '색인 막음'}), sitemap.xml ${server.PUBLIC_PAGES.length}개 주소`,
)
