#!/usr/bin/env node
/**
 * Generates the GitHub Pages landing page for Paperback 0.8 and 0.9 bundles
 * and keeps the README source table in sync with versioning.json.
 *
 * Usage:
 *   node scripts/generate-site.js <bundleFolder> [--next <folder>] [--readme <path>] [--root <dir>] [--no-status]
 *
 * - <bundleFolder>  folder containing 0.8 versioning.json (e.g. bundles/omakase)
 * - --next          folder containing 0.9 versioning.json (e.g. bundles/0.9)
 * - --readme        extra README to write (e.g. bundles/README.md for gh-pages)
 * - --root          root output folder (e.g. bundles) for the main index.html and shared assets
 * - --no-status     skip live backend pings
 *
 * Status rules: GET with a 12s timeout (reads at most 64 KB of 2xx bodies).
 * Down: DNS/network failure, timeout, HTTP 404/410/520-530, or a 2xx page whose
 * <title> matches a closed-site or domain-for-sale notice. 403 and 503 stay
 * Working (Cloudflare challenge).
 * Manual overrides live in repo-status.json: { "Mangasusu": "Working" }
 */
const fs = require('fs')
const path = require('path')

const args = process.argv.slice(2)
const VALUE_FLAGS = new Set(['--next', '--readme', '--root'])
const flagValues = {}
const positional = []
let skipStatus = false

for (let i = 0; i < args.length; i++) {
    const arg = args[i]
    if (arg === '--no-status') {
        skipStatus = true
    } else if (VALUE_FLAGS.has(arg)) {
        flagValues[arg] = args[i + 1] ?? null
        i++
    } else if (!arg.startsWith('--')) {
        positional.push(arg)
    }
}

const bundleFolder = positional[0] ?? 'bundles/omakase'
const nextFolder = flagValues['--next'] ?? null
const extraReadme = flagValues['--readme'] ?? null
const rootDir = flagValues['--root'] ?? null

const versioningPath = path.join(bundleFolder, 'versioning.json')
if (!fs.existsSync(versioningPath)) {
    console.error(`versioning.json not found at ${versioningPath} - run "npm run bundle -- --folder=<branch>" first`)
    process.exit(1)
}
const { buildTime, sources } = JSON.parse(fs.readFileSync(versioningPath, 'utf8'))
const folderName = path.basename(path.resolve(bundleFolder))

let nextData = null
let nextFolderName = null
if (nextFolder) {
    const nextVersioningPath = path.join(nextFolder, 'versioning.json')
    if (fs.existsSync(nextVersioningPath)) {
        nextData = JSON.parse(fs.readFileSync(nextVersioningPath, 'utf8'))
        nextFolderName = path.basename(path.resolve(nextFolder))
    } else {
        console.log(`0.9 bundle not found at ${nextFolder} - building 0.8-only page`)
    }
}
const hasNext = Boolean(nextData)
const nextSources = nextData?.sources ?? []

const GITHUB_USER = 'naufaljct48'
const PAGES_ROOT = `https://${GITHUB_USER}.github.io/nopools-ext`
const REPO_URL = `https://github.com/${GITHUB_USER}/nopools-ext`
const APP_STORE_URL = 'https://apps.apple.com/app/id1626613373'
const FEATURED_NAMES = ['Kiryuu', 'Komiku', 'Shinigami', 'Ikiru', 'WestManga']

const CLOSED_TITLE_RE = /permanently closed|website (has been )?closed|domain (is )?for sale/i
const MAX_PING_BYTES = 64 * 1024

const ASSETS_DIR = path.join(__dirname, 'assets')
const LOGO_SOURCE = path.join(ASSETS_DIR, 'paperback-logo.svg')
const OG_SOURCE = path.join(ASSETS_DIR, 'og.png')
const FONTS_SOURCE = path.join(ASSETS_DIR, 'fonts')
const HAS_OG_IMAGE = fs.existsSync(OG_SOURCE)

// ── catalog merge (0.8 primary + 0.9-only additions) ──────────────────────
const ids08 = new Set(sources.map(s => s.id))
const ids09 = new Set(nextSources.map(s => s.id))

const catalog = [
    ...sources.map(s => ({
        ...s,
        editionOnly: hasNext && !ids09.has(s.id) ? '0.8' : null,
        iconFor: (prefix) => `${prefix}${folderName}/${s.id}/includes/${s.icon || 'icon.png'}`
    })),
    ...(hasNext
        ? nextSources
            .filter(s => !ids08.has(s.id))
            .map(s => ({
                id: s.id,
                name: s.name,
                desc: s.description || '',
                contentRating: s.contentRating,
                badges: s.badges,
                language: s.language,
                websiteBaseURL: null,
                editionOnly: '0.9',
                iconFor: (prefix) => `${prefix}${nextFolderName}/${s.id}/static/${s.icon || 'icon.png'}`
            }))
        : [])
]

const latestBuildTime = (() => {
    const t08 = buildTime ? Date.parse(buildTime) : 0
    const t09 = nextData?.buildTime ? Date.parse(nextData.buildTime) : 0
    return t09 > t08 ? nextData.buildTime : buildTime
})()

// ── status ────────────────────────────────────────────────────────────────
const overrides = fs.existsSync('repo-status.json')
    ? JSON.parse(fs.readFileSync('repo-status.json', 'utf8'))
    : {}

async function readHeadChunk(res, maxBytes) {
    if (!res.body || typeof res.body.getReader !== 'function') {
        const text = await res.text()
        return text.slice(0, maxBytes)
    }
    const reader = res.body.getReader()
    const decoder = new TextDecoder('utf-8', { fatal: false })
    let bytes = 0
    let text = ''
    try {
        while (bytes < maxBytes) {
            const { value, done } = await reader.read()
            if (done) break
            const remaining = maxBytes - bytes
            const chunk = value.byteLength > remaining ? value.subarray(0, remaining) : value
            text += decoder.decode(chunk, { stream: true })
            bytes += chunk.byteLength
        }
        text += decoder.decode()
    } finally {
        reader.cancel().catch(() => {})
    }
    return text
}

async function ping(url) {
    try {
        const res = await fetch(url, {
            method: 'GET',
            redirect: 'follow',
            signal: AbortSignal.timeout(12000),
            headers: { 'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Paperback/0.8' }
        })
        const code = res.status
        if (code === 404 || code === 410 || (code >= 520 && code <= 530)) {
            res.body?.cancel().catch(() => {})
            return false
        }
        if (code >= 200 && code < 300) {
            const body = await readHeadChunk(res, MAX_PING_BYTES)
            const titleMatch = body.match(/<title[^>]*>([\s\S]*?)<\/title>/i)
            if (titleMatch && CLOSED_TITLE_RE.test(titleMatch[1])) {
                return false
            }
            return true
        }
        res.body?.cancel().catch(() => {})
        return true // 403/503 (Cloudflare challenge) and other live HTTP answers stay Working
    } catch {
        return false // DNS fail / timeout / refused
    }
}

async function resolveStatuses() {
    const status = {}
    await Promise.all(catalog.map(async s => {
        if (overrides[s.name]) { status[s.name] = overrides[s.name]; return }
        if (skipStatus || !s.websiteBaseURL) { status[s.name] = 'Working'; return }
        status[s.name] = await ping(s.websiteBaseURL) ? 'Working' : 'Backend Down'
    }))
    return status
}

const EVERYONE_RATING = { label: 'Semua umur', cls: 'everyone', flag: 'everyone' }
const RATING = {
    ADULT: { label: '18+', cls: 'adult', flag: 'adult' },
    MATURE: { label: 'Mature', cls: 'mature', flag: 'mature' },
    EVERYONE: EVERYONE_RATING,
    SAFE: EVERYONE_RATING
}

const esc = (value) => String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

const formatDate = (value) => new Date(value || Date.now())
    .toLocaleDateString('id-ID', { year: 'numeric', month: 'long', day: 'numeric' })

const titleCase = (value) => String(value).charAt(0).toUpperCase() + String(value).slice(1)

const joinIndonesian = (items) => {
    if (items.length <= 1) return items[0] ?? ''
    if (items.length === 2) return `${items[0]} dan ${items[1]}`
    return `${items.slice(0, -1).join(', ')}, dan ${items[items.length - 1]}`
}

const languageFlag = (source) => {
    if (/multi/i.test(source.language ?? '')) return '🌐'
    if ((source.tags ?? []).some(tag => /multi/i.test(tag?.text ?? ''))) return '🌐'
    if ((source.badges ?? []).some(badge => /multi/i.test(badge?.label ?? ''))) return '🌐'
    return '🇮🇩'
}

// A superseded branch carries repo-notice.json: { "movedTo": "omakase", "message": "..." }.
const notice = fs.existsSync('repo-notice.json')
    ? JSON.parse(fs.readFileSync('repo-notice.json', 'utf8'))
    : null

// ── styles ────────────────────────────────────────────────────────────────
const STYLE = `
*{box-sizing:border-box;margin:0;padding:0}
:root{
  --bg:#0a0c11;--panel:#131823;--panel-2:#171d2b;--border:#232c3d;
  --text:#e8edf6;--muted:#8b97ad;--accent:#e97991;--accent-ink:#141016;--accent-2:#7aa2f7;--link:var(--accent);
  --ok:#4ade80;--down:#fbbf24;--danger:#f87171;--shadow:0 10px 30px rgba(0,0,0,.35);
  --radius:16px;
  --font-display:"Bricolage Grotesque",-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;
  --font-body:"Plus Jakarta Sans",-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;
}
@media (prefers-color-scheme: light){
  :root{
    --bg:#f6f7fb;--panel:#ffffff;--panel-2:#f7f9fd;--border:#e2e7f0;
    --text:#141a25;--muted:#5c6880;--link:#b8254c;
    --ok:#15803d;--down:#a65206;--danger:#c81e1e;
    --shadow:0 10px 30px rgba(20,26,37,.08);
  }
}
html{scroll-behavior:smooth}
body{
  background:
    radial-gradient(1100px 520px at 12% -8%, color-mix(in srgb, var(--accent) 20%, transparent), transparent 60%),
    radial-gradient(900px 480px at 92% 0%, color-mix(in srgb, var(--accent-2) 16%, transparent), transparent 55%),
    var(--bg);
  color:var(--text);min-height:100vh;line-height:1.5;
  font-family:var(--font-body);
  -webkit-font-smoothing:antialiased;
}
a{color:inherit}
.wrap{max-width:1080px;margin:0 auto;padding:56px 20px 96px}
.hero{text-align:center;margin-bottom:40px}
.brand{display:inline-flex;align-items:center;gap:10px;margin-bottom:18px;
  font-family:var(--font-display);font-weight:700;font-size:1.05rem;letter-spacing:-.01em}
.logo{width:34px;height:34px;border-radius:10px;display:block;object-fit:cover;
  box-shadow:var(--shadow);background:var(--panel)}
h1,h2,h3,.btn{font-family:var(--font-display)}
h1{font-size:clamp(1.85rem,4.6vw,2.75rem);font-weight:700;line-height:1.04;letter-spacing:-.03em;
  text-wrap:balance;max-width:22ch;margin:0 auto}
.tagline{color:var(--muted);margin:14px auto 0;font-size:.98rem;max-width:52ch}
.cta{display:flex;gap:12px;justify-content:center;flex-wrap:wrap;margin-top:26px}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:13px 22px;border-radius:999px;
  text-decoration:none;font-weight:650;font-size:.94rem;white-space:nowrap;border:1px solid transparent;
  transition:transform .12s ease,box-shadow .12s ease,background .12s}
.btn.primary{background:var(--accent);color:var(--accent-ink);box-shadow:var(--shadow)}
.btn.ghost{background:var(--panel);border-color:var(--border);color:var(--text)}
.btn:hover{transform:translateY(-2px)}
.btn:active{transform:translateY(0) scale(.985)}
.hero-note{color:var(--muted);font-size:.84rem;margin:14px auto 0;max-width:54ch;text-wrap:balance}
.hero-note+.hero-note{margin-top:6px}
.hero-note a{color:var(--link);text-decoration:none;font-weight:600}
.hero-note a:hover{text-decoration:underline}
.stats{display:flex;gap:8px;justify-content:center;flex-wrap:wrap;margin-top:22px}
.stat{background:var(--panel);border:1px solid var(--border);border-radius:999px;padding:6px 13px;font-size:.8rem;color:var(--muted);white-space:nowrap}
.stat b{color:var(--text);font-weight:650}
.dot{display:inline-block;width:7px;height:7px;border-radius:50%;margin-right:7px;vertical-align:middle}
.dot.ok{background:var(--ok);box-shadow:0 0 0 4px color-mix(in srgb,var(--ok) 22%, transparent)}
.dot.down{background:var(--down);box-shadow:0 0 0 4px color-mix(in srgb,var(--down) 22%, transparent)}
.info-box{background:var(--panel);border:1px solid var(--border);border-radius:var(--radius);padding:22px 24px;margin:24px 0}
.info-box h2{font-size:1.08rem;font-weight:700;letter-spacing:-.015em;margin-bottom:10px}
.info-box p{color:var(--muted);font-size:.88rem;line-height:1.6}
.info-box p+p,.info-box ol+p{margin-top:10px}
.info-box ol{color:var(--muted);font-size:.88rem;line-height:1.6;padding-left:20px}
.info-box li+li{margin-top:6px}
.info-box a{color:var(--link);text-decoration:none;font-weight:600}
.info-box a:hover{text-decoration:underline}
.info-stack{display:grid;gap:14px;margin-top:36px}
.info-stack .info-box{margin:0}
.toolbar{display:flex;gap:12px;flex-wrap:wrap;align-items:center;justify-content:space-between;
  margin:36px 0 18px;position:sticky;top:0;z-index:5;padding:14px 0;
  background:linear-gradient(var(--bg) 72%, transparent)}
.search{flex:1 1 260px;position:relative}
.search input{width:100%;padding:12px 16px 12px 42px;border-radius:12px;font-size:.92rem;font-family:inherit;
  background:var(--panel);border:1px solid var(--border);color:var(--text);outline:none;transition:border-color .15s,box-shadow .15s}
.search input:focus{border-color:var(--accent);box-shadow:0 0 0 4px color-mix(in srgb,var(--accent) 18%, transparent)}
.search svg{position:absolute;left:14px;top:50%;transform:translateY(-50%);opacity:.55}
.filters{display:flex;gap:6px;flex-wrap:wrap}
.chip-btn{padding:8px 13px;border-radius:999px;border:1px solid var(--border);background:var(--panel);
  color:var(--muted);font-size:.8rem;font-family:inherit;cursor:pointer;font-weight:600;white-space:nowrap;transition:.15s}
.chip-btn:hover{color:var(--text);border-color:color-mix(in srgb,var(--accent) 45%, var(--border))}
.chip-btn[aria-pressed="true"]{background:color-mix(in srgb,var(--accent) 16%, var(--panel));color:var(--text);border-color:var(--accent)}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr));gap:14px}
.card{display:flex;align-items:center;gap:14px;background:var(--panel);border:1px solid var(--border);
  border-radius:var(--radius);padding:16px;transition:transform .14s ease,border-color .14s,box-shadow .14s;position:relative}
.card:hover{transform:translateY(-3px);border-color:color-mix(in srgb,var(--accent) 40%, var(--border));box-shadow:var(--shadow)}
.card.is-down{opacity:.72}
.icon{width:54px;height:54px;border-radius:14px;object-fit:cover;flex-shrink:0;background:var(--panel-2);border:1px solid var(--border)}
.body{flex:1;min-width:0}
.name{font-size:1rem;font-weight:700;letter-spacing:-.01em;margin-bottom:3px;padding-right:34px;display:flex;align-items:center;gap:7px}
.desc{color:var(--muted);font-size:.77rem;line-height:1.45;margin-bottom:9px;
  display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.meta{display:flex;gap:5px;flex-wrap:wrap}
.chip{font-size:.68rem;padding:3px 8px;border-radius:999px;border:1px solid var(--border);color:var(--muted);white-space:nowrap;font-weight:600}
.chip.adult{color:var(--danger);border-color:color-mix(in srgb,var(--danger) 45%, transparent)}
.chip.mature{color:var(--down);border-color:color-mix(in srgb,var(--down) 45%, transparent)}
.chip.everyone{color:var(--ok);border-color:color-mix(in srgb,var(--ok) 40%, transparent)}
.chip.status.ok{color:var(--ok);border-color:color-mix(in srgb,var(--ok) 40%, transparent)}
.chip.status.down{color:var(--down);border-color:color-mix(in srgb,var(--down) 45%, transparent)}
.site{position:absolute;top:6px;right:6px;width:40px;height:40px;display:flex;align-items:center;justify-content:center;
  color:var(--muted);text-decoration:none;font-size:1rem;border-radius:10px;transition:.15s}
.site:hover{color:var(--link);background:var(--panel-2)}
.empty{display:none;text-align:center;color:var(--muted);padding:48px 0;font-size:.92rem}
.notice{margin:8px 0 4px;padding:20px 22px;border-radius:var(--radius);text-align:center;
  border:1px solid color-mix(in srgb,var(--down) 45%, var(--border));
  background:color-mix(in srgb,var(--down) 10%, var(--panel))}
.notice strong{font-size:1.02rem;letter-spacing:-.01em}
.notice p{color:var(--muted);font-size:.87rem;margin:8px auto 14px;max-width:56ch}
.notice p.small{font-size:.78rem;margin:12px 0 0}
code{background:var(--panel);border:1px solid var(--border);border-radius:7px;padding:3px 8px;font-size:.78rem;overflow-wrap:anywhere}
footer{margin-top:56px;text-align:center;color:var(--muted);font-size:.82rem;line-height:1.9}
footer a{color:var(--link);text-decoration:none}
footer a:hover{text-decoration:underline}
.repo-urls{display:flex;flex-wrap:wrap;gap:6px 16px;justify-content:center;margin:4px 0 8px}
@media (max-width:560px){
  .wrap{padding:36px 16px 72px}
  .cta{flex-direction:column;align-items:stretch}
  .cta .btn{width:100%;padding:13px 16px;font-size:.9rem}
  .toolbar{position:static}
  .info-box{padding:18px}
  .card{padding:14px;gap:12px}
  .icon{width:48px;height:48px;border-radius:12px}
}
@media (prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}}
`

const fontFaces = (prefix) => `@font-face{font-family:"Bricolage Grotesque";src:url("${prefix}fonts/bricolage-grotesque.woff2") format("woff2");font-weight:200 800;font-style:normal;font-display:swap}
@font-face{font-family:"Plus Jakarta Sans";src:url("${prefix}fonts/plus-jakarta-sans.woff2") format("woff2");font-weight:200 800;font-style:normal;font-display:swap}`

// ── landing page ──────────────────────────────────────────────────────────
function buildNoticeBanner() {
    if (!notice?.movedTo) return ''
    return `    <div class="notice">
      <strong>This repository has moved.</strong>
      <p>${esc(notice.message || `It is now published as “${titleCase(notice.movedTo)}”. This copy still works but no longer receives new sources — please add the new one in Paperback.`)}</p>
      <a class="btn primary" href="paperback://addRepo?displayName=${encodeURIComponent(`Nopools ${titleCase(notice.movedTo)} (0.8)`)}&amp;url=${encodeURIComponent(`${PAGES_ROOT}/${notice.movedTo}`)}">＋ Add the new repository</a>
      <p class="small">New base URL: <code>${PAGES_ROOT}/${esc(notice.movedTo)}</code></p>
    </div>
`
}

function buildLandingHtml({ prefix, noindex = false, banner = '' }, status) {
    const canonicalUrl = `${PAGES_ROOT}/`
    const ogImageUrl = HAS_OG_IMAGE ? `${PAGES_ROOT}/og.png` : null
    const repoUrl08 = `${PAGES_ROOT}/${folderName}`
    const addUrl08 = `paperback://addRepo?displayName=${encodeURIComponent(`Nopools ${titleCase(folderName)} (0.8)`)}&amp;url=${encodeURIComponent(repoUrl08)}`
    const repoUrl09 = hasNext ? `${PAGES_ROOT}/${nextFolderName}` : null
    const addUrl09 = hasNext
        ? `paperback://addRepo?displayName=${encodeURIComponent('Nopools (0.9)')}&amp;url=${encodeURIComponent(repoUrl09)}`
        : null

    const featured = FEATURED_NAMES
        .filter(name => catalog.some(s => s.name === name || s.id === name))
        .slice(0, 5)
    const editionPhrase = hasNext ? 'Paperback 0.9 atau 0.8' : 'Paperback 0.8'
    const pageTitle = 'Nopools: extension Paperback bahasa Indonesia untuk iPhone dan iPad'
    const pageDesc = featured.length > 0
        ? `Tambahkan ${catalog.length} source manga, manhwa, dan manhua ke ${editionPhrase} di iPhone dan iPad, termasuk ${joinIndonesian(featured)}.`
        : `Tambahkan ${catalog.length} source manga, manhwa, dan manhua ke ${editionPhrase} di iPhone dan iPad.`

    const cards = catalog
        .slice().sort((a, b) => a.name.localeCompare(b.name))
        .map(s => {
            const r = RATING[s.contentRating] ?? EVERYONE_RATING
            const st = status[s.name] ?? 'Working'
            const ok = st === 'Working'
            const statusLabel = ok ? 'Jalan' : 'Mati'
            const icon = s.iconFor(prefix)
            const editionChip = s.editionOnly ? `\n            <span class="chip">hanya ${esc(s.editionOnly)}</span>` : ''
            return `      <article class="card${ok ? '' : ' is-down'}" data-name="${esc(s.name.toLowerCase())}" data-rating="${r.flag}" data-status="${ok ? 'ok' : 'down'}">
        <img class="icon" src="${esc(icon)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">
        <div class="body">
          <h3 class="name">${esc(s.name)} <span aria-hidden="true">${languageFlag(s)}</span></h3>
          <p class="desc">${esc(s.desc || '')}</p>
          <div class="meta">
            <span class="chip ${r.cls}">${r.label}</span>
            <span class="chip status ${ok ? 'ok' : 'down'}">${ok ? '●' : '▲'} ${statusLabel}</span>${editionChip}
          </div>
        </div>
        ${s.websiteBaseURL ? `<a class="site" href="${esc(s.websiteBaseURL)}" target="_blank" rel="noopener" title="Buka ${esc(s.name)}" aria-label="Buka ${esc(s.name)}">↗</a>` : ''}
      </article>`
        }).join('\n')

    const working = catalog.filter(s => (status[s.name] ?? 'Working') === 'Working').length
    const down = catalog.length - working
    const adult = catalog.filter(s => s.contentRating === 'ADULT').length

    const ctaButtons = hasNext
        ? `      <a class="btn primary" href="${addUrl09}">Pasang untuk Paperback 0.9</a>
      <a class="btn ghost" href="${addUrl08}">Pasang untuk Paperback 0.8</a>`
        : `      <a class="btn primary" href="${addUrl08}">Pasang untuk Paperback 0.8</a>`

    const helperLine = hasNext
        ? '\n    <p class="hero-note">Baru pasang atau update Paperback dari App Store? Pilih&nbsp;0.9. Versinya tertulis di Settings Paperback, di bawah logo.</p>'
        : ''

    const moveNote = hasNext
        ? '\n    <p>Pernah memakai source Nopools di Paperback 0.8? <a href="#pindah">Hapus dulu source lamanya</a>.</p>'
        : ''

    const moveHelpBox = hasNext
        ? `      <section class="info-box" id="pindah">
        <h2>Pindah dari source 0.8?</h2>
        <ol>
          <li>Backup library kamu dulu.</li>
          <li>Di Paperback, buka Settings, lalu Extensions. Hapus source Nopools yang lama dan repo Nopools Omakase (0.8).</li>
          <li>Tekan Pasang untuk Paperback 0.9 di halaman ini, lalu pasang lagi source-nya.</li>
        </ol>
        <p>Kalau source lama tidak dihapus dulu, bisa muncul error <code>Can't find variable: Sources</code>.</p>
      </section>

`
        : ''

    const blurHelpBox = hasNext
        ? `      <section class="info-box">
        <h2>Sampul buram di Paperback 0.9?</h2>
        <p>Paperback 0.9 memburamkan sampul Mature, sampul 18+, dan judul lama yang dulu dibuka lewat source 0.8. Gambarnya tidak rusak.</p>
        <p>Untuk membukanya, buka Settings iPhone, lalu Apps, lalu Paperback, dan nyalakan Content Settings. Setelah itu buka Settings di Paperback, lalu General Settings, dan nyalakan semua pilihan di Library Content Settings dan Search Content Settings.</p>
        <p>Kalau semua sampul di halaman depan source buram, kamu masih memakai source 0.8. <a href="#pindah">Ikuti langkah pindahnya</a>.</p>
      </section>

`
        : ''

    const cloudflareLine = hasNext
        ? 'Muncul pesan Cloudflare? Di Paperback 0.9, tekan banner di bagian atas. Di 0.8, buka halaman depan source itu, lalu tekan ikon awan.'
        : 'Muncul pesan Cloudflare? Buka halaman depan source itu di Paperback, lalu tekan ikon awan.'

    const footerUrls = hasNext
        ? `<span>Paperback 0.9: <code>${esc(repoUrl09)}</code></span> <span>Paperback 0.8: <code>${esc(repoUrl08)}</code></span>`
        : `<span>Paperback 0.8: <code>${esc(repoUrl08)}</code></span>`

    return `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">${noindex ? '\n<meta name="robots" content="noindex">' : ''}
<meta name="description" content="${esc(pageDesc)}">
<meta name="color-scheme" content="dark light">
<title>${esc(pageTitle)}</title>
<link rel="canonical" href="${esc(canonicalUrl)}">
<link rel="icon" href="${prefix}paperback-logo.svg" type="image/svg+xml">
<link rel="preload" href="${prefix}fonts/bricolage-grotesque.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="${prefix}fonts/plus-jakarta-sans.woff2" as="font" type="font/woff2" crossorigin>
<meta property="og:type" content="website">
<meta property="og:locale" content="id_ID">
<meta property="og:title" content="${esc(pageTitle)}">
<meta property="og:description" content="${esc(pageDesc)}">
<meta property="og:url" content="${esc(canonicalUrl)}">${ogImageUrl ? `
<meta property="og:image" content="${esc(ogImageUrl)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">` : ''}
<meta name="twitter:card" content="summary_large_image">
<style>${fontFaces(prefix)}${STYLE}</style>
</head>
<body>
<div class="wrap">
  <header class="hero">
    <div class="brand">
      <img class="logo" src="${prefix}paperback-logo.svg" alt="" width="34" height="34">
      <span>Nopools</span>
    </div>
    <h1>Komik bahasa Indonesia di iPhone dan iPad</h1>
    <p class="tagline">${catalog.length} source manga, manhwa, dan manhua untuk aplikasi Paperback.</p>
    <div class="cta">
${ctaButtons}
    </div>${helperLine}
    <p class="hero-note">Belum punya aplikasinya? <a href="${APP_STORE_URL}" target="_blank" rel="noopener">Ambil Paperback di App Store</a></p>
    <div class="stats">
      <span class="stat"><b>${catalog.length}</b> source</span>
      <span class="stat"><span class="dot ok"></span><b>${working}</b> jalan</span>${down > 0 ? `
      <span class="stat"><span class="dot down"></span><b>${down}</b> mati</span>` : ''}
      <span class="stat"><b>${adult}</b> khusus 18+</span>
      <span class="stat">diperbarui <b>${formatDate(latestBuildTime)}</b></span>
    </div>
  </header>

${banner}  <section class="info-box">
    <h2>Cara pasang</h2>
    <ol>
      <li>Pasang Paperback dari App Store.</li>
      <li>Buka halaman ini di iPhone atau iPad, lalu tekan tombol sesuai versi Paperback kamu.</li>
      <li>Di Paperback, buka Settings, lalu Extensions. Pilih Nopools dan pasang source yang kamu mau.</li>
    </ol>${moveNote}
  </section>

  <div class="toolbar">
    <div class="search">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
      <input id="q" type="search" placeholder="Cari source" autocomplete="off" aria-label="Cari source">
    </div>
    <div class="filters" role="group" aria-label="Filter source">
      <button class="chip-btn" data-filter="all" aria-pressed="true">Semua</button>
      <button class="chip-btn" data-filter="ok" aria-pressed="false">Jalan</button>
      <button class="chip-btn" data-filter="down" aria-pressed="false">Mati</button>
      <button class="chip-btn" data-filter="everyone" aria-pressed="false">Semua umur</button>
      <button class="chip-btn" data-filter="adult" aria-pressed="false">18+</button>
    </div>
  </div>

  <main>
    <div class="grid" id="grid">
${cards}
    </div>
    <p class="empty" id="empty">Tidak ada source yang cocok.</p>

    <div class="info-stack">
${moveHelpBox}${blurHelpBox}      <section class="info-box">
        <h2>Source tidak kebuka?</h2>
        <p>Coba ganti DNS dulu. Beberapa provider internet di Indonesia memblokir situs komik, jadi source terlihat mati padahal situsnya hidup. Aplikasi 1.1.1.1 dari Cloudflare biasanya cukup.</p>
        <p>${cloudflareLine}</p>
        <p>Masih error? Tulis di <a href="${REPO_URL}/issues">GitHub Issues</a>: nama source, judul komik, chapter yang bermasalah, dan versi Paperback kamu.</p>
      </section>
    </div>
  </main>

  <footer>
    <p>Alamat repo, kalau tombolnya tidak membuka Paperback:</p>
    <p class="repo-urls">${footerUrls}</p>
    <p>Masih memakai repo lama Nopools Mangastream? Tambahkan alamat di atas, repo lama sudah tidak diperbarui.</p>
    <p><a href="${REPO_URL}">GitHub</a> · <a href="${REPO_URL}/issues">Lapor error</a> · <a href="${REPO_URL}/blob/${esc(folderName)}/LICENSE">GPL-3.0</a></p>
    <p lang="en">Indonesian manga, manhwa and manhua sources for Paperback on iOS, plus multi-language Comick.</p>
  </footer>
</div>
<script>
(function(){
  var cards=[].slice.call(document.querySelectorAll('.card'));
  var q=document.getElementById('q'),empty=document.getElementById('empty');
  var buttons=[].slice.call(document.querySelectorAll('.chip-btn'));
  var filter='all';
  function apply(){
    var term=(q.value||'').trim().toLowerCase(),shown=0;
    cards.forEach(function(card){
      var matchTerm=!term||card.dataset.name.indexOf(term)>-1;
      var matchFilter=filter==='all'
        ||(filter==='ok'||filter==='down'?card.dataset.status===filter:card.dataset.rating===filter);
      var show=matchTerm&&matchFilter;
      card.style.display=show?'':'none';
      if(show)shown++;
    });
    empty.style.display=shown?'none':'block';
  }
  q.addEventListener('input',apply);
  buttons.forEach(function(button){
    button.addEventListener('click',function(){
      filter=button.dataset.filter;
      buttons.forEach(function(b){b.setAttribute('aria-pressed',String(b===button))});
      apply();
    });
  });
})();
</script>
</body>
</html>
`
}

// ── README table sync ─────────────────────────────────────────────────────
const BEGIN_TAG = '<!-- SOURCES:BEGIN - auto-synced from versioning.json by scripts/generate-site.js; do not edit between markers -->'
const BEGIN = '<!-- SOURCES:BEGIN'
const END = '<!-- SOURCES:END -->'

function buildTable(status) {
    const sorted = catalog.slice().sort((a, b) => a.name.localeCompare(b.name))
    const rows = sorted.map(s => {
        const rating = (RATING[s.contentRating] ?? EVERYONE_RATING).label
        const st = status[s.name] ?? 'Working'
        const statusCell = st === 'Working' ? '✅ Jalan' : '⚠️ Mati'
        return `| ${s.name} ${languageFlag(s)} | ${statusCell} | ${rating} |`
    }).join('\n')

    const working = sorted.filter(s => (status[s.name] ?? 'Working') === 'Working').length
    const broken = sorted.filter(s => (status[s.name] ?? 'Working') !== 'Working').map(s => s.name).join(', ')
    const statusLine = working === sorted.length
        ? `Semua ${sorted.length} source jalan.`
        : `${working} dari ${sorted.length} source jalan. Mati: ${broken}.`

    return `${BEGIN_TAG}
| Source | Status | Rating |
|--------|:------:|:------:|
${rows}

### Pembaruan terakhir
${formatDate(Date.now())}

${statusLine}
${END}`
}

/**
 * The gh-pages README is generated directly from the source branch's README.md
 * after its source table is patched, so the two never drift apart.
 */
function buildRootReadme() {
    const body = fs.existsSync('./README.md') ? fs.readFileSync('./README.md', 'utf8') : ''
    const eol = body.includes('\r\n') ? '\r\n' : '\n'
    const noticeComment = `<!-- Generated from README.md on branch ${folderName} by scripts/generate-site.js. Edit README.md on branch ${folderName} instead. -->${eol}`
    return noticeComment + body
}

function patchReadme(file, status) {
    if (!fs.existsSync(file)) return false
    const h = fs.readFileSync(file, 'utf8')
    if (!h.includes(BEGIN) || !h.includes(END)) return false
    const eol = h.includes('\r\n') ? '\r\n' : '\n'
    const before = h.slice(0, h.indexOf(BEGIN))
    const after = h.slice(h.indexOf(END) + END.length)
    const table = buildTable(status).replace(/\r?\n/g, eol)
    fs.writeFileSync(file, before + table + after)
    return true
}

function copyLogo(targetDir) {
    if (!fs.existsSync(LOGO_SOURCE)) {
        console.log(`!! ${LOGO_SOURCE} missing - pages will show a broken logo`)
        return
    }
    fs.copyFileSync(LOGO_SOURCE, path.join(targetDir, 'paperback-logo.svg'))
}

function copyOgImage(targetDir) {
    if (!HAS_OG_IMAGE) return
    fs.copyFileSync(OG_SOURCE, path.join(targetDir, 'og.png'))
}

function copyFonts(targetDir) {
    if (!fs.existsSync(FONTS_SOURCE)) {
        console.log(`!! ${FONTS_SOURCE} missing - pages will fall back to system fonts`)
        return
    }
    const dest = path.join(targetDir, 'fonts')
    fs.mkdirSync(dest, { recursive: true })
    for (const file of fs.readdirSync(FONTS_SOURCE)) {
        const srcPath = path.join(FONTS_SOURCE, file)
        if (fs.statSync(srcPath).isFile()) {
            fs.copyFileSync(srcPath, path.join(dest, file))
        }
    }
}

// ── main ──────────────────────────────────────────────────────────────────
;(async () => {
    const status = await resolveStatuses()
    const isSuperseded = Boolean(notice?.movedTo)

    const bundleIndex = path.join(bundleFolder, 'index.html')
    fs.writeFileSync(
        bundleIndex,
        buildLandingHtml({ prefix: '../', noindex: isSuperseded, banner: buildNoticeBanner() }, status)
    )
    copyLogo(bundleFolder)
    copyOgImage(bundleFolder)
    console.log(`wrote ${bundleIndex}${isSuperseded ? ` (moved-to notice -> ${notice.movedTo})` : ''}`)

    if (!isSuperseded) {
        if (hasNext) {
            const nextIndex = path.join(nextFolder, 'index.html')
            fs.writeFileSync(
                nextIndex,
                buildLandingHtml({ prefix: '../', noindex: false, banner: '' }, status)
            )
            console.log(`wrote ${nextIndex}`)
        }

        if (rootDir) {
            if (fs.existsSync(rootDir)) {
                const rootIndex = path.join(rootDir, 'index.html')
                fs.writeFileSync(
                    rootIndex,
                    buildLandingHtml({ prefix: './', noindex: false, banner: '' }, status)
                )
                copyLogo(rootDir)
                copyOgImage(rootDir)
                copyFonts(rootDir)
                console.log(`wrote ${rootIndex}`)
            } else {
                console.log(`skipped root index (${rootDir} not found)`)
            }
        }
    }

    // The source-branch README is hand-written outside the markers, so only the table
    // is replaced there. The gh-pages README is generated from that patched file.
    console.log(patchReadme('./README.md', status) ? 'synced ./README.md' : `skipped ./README.md (no ${BEGIN} markers)`)

    if (extraReadme && !isSuperseded) {
        fs.writeFileSync(extraReadme, buildRootReadme())
        console.log(`rewrote ${extraReadme}`)
    } else if (extraReadme) {
        // A deprecated branch must never overwrite the published README with its own
        // stale source table - the active branch owns that file
        console.log(`skipped ${extraReadme} (this branch is deprecated)`)
    }
    console.log('status:', JSON.stringify(status))
})()
