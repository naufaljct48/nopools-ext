#!/usr/bin/env node
/**
 * Compares local source domains in src/ against the Keiyoushi extension index.
 *
 * Usage:
 *   node scripts/check-domains.js [--new] [--nsfw] [--write]
 */
const fs = require('fs')
const path = require('path')

const INDEX_URL = 'https://raw.githubusercontent.com/keiyoushi/extensions/repo/index.json'
const PKG_PREFIX = 'eu.kanade.tachiyomi.extension.'
const MOBILE_SAFARI_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'

const PACKAGE_MAP = {
    AinzScan: 'id.ainzscansid',
    ApKomik: 'id.apkomik',
    BacaKomik: 'id.bacakomik',
    DoujinDesu: 'id.doujindesu',
    Ikiru: 'id.mangatale',
    Kanzenin: 'id.kanzenin',
    Kiryuu: 'id.kiryuu',
    KomikIndoTop: 'id.komikindo',
    KomikStation: 'id.komikstation',
    KomikTap: 'id.komiktap',
    Komiku: 'id.komiku',
    KomikuAsia: 'id.komikucom',
    LumosKomik: 'id.lumoskomik',
    MGKomik: 'id.mgkomik',
    Mangasusu: 'id.mangasusu',
    Manhwalist: 'id.manhwalistid',
    Shinigami: 'id.shinigami',
    Voratoon: 'id.komikcast',
    WestManga: 'id.westmanga'
}

const SKIP_NOTES = {
    Comick: 'tidak ada di daftar bahasa Indonesia'
}

const args = process.argv.slice(2)
const showNew = args.includes('--new')
const includeNsfw = args.includes('--nsfw')
const writeDoc = args.includes('--write')

const DOMAIN_RE = /\b(?:DOMAIN|BASE_URL|WEBSITE_BASE)\s*(?::\s*string\s*)?=\s*['"](https:\/\/[^'"]+)['"]/
const DOMAINS_ARR_RE = /\bDOMAINS\s*(?::[^=]+)?=\s*\[\s*['"](https:\/\/[^'"]+)['"]/
const HTTPS_URL_RE = /https:\/\/[a-z0-9.-]+/gi

function normalizeHost(rawUrl) {
    try {
        return new URL(rawUrl).hostname.toLowerCase().replace(/^www\./, '')
    } catch {
        return ''
    }
}

function errorCode(err) {
    if (!err) return 'UNKNOWN'
    if (err.name === 'TimeoutError' || err.name === 'AbortError') return 'TIMEOUT'
    return err.cause?.code || err.code || err.cause?.name || err.name || err.message || 'UNKNOWN'
}

function formatDateId(value) {
    return new Date(value || Date.now())
        .toLocaleDateString('id-ID', { year: 'numeric', month: 'long', day: 'numeric' })
}

function contentLabel(warning) {
    if (warning === 'CONTENT_WARNING_SAFE' || warning === 'SAFE') return 'Aman'
    if (warning === 'CONTENT_WARNING_MIXED' || warning === 'MIXED') return 'Campuran'
    return warning || '-'
}

function readLocalSources(srcDir) {
    const entries = fs.readdirSync(srcDir, { withFileTypes: true })
        .filter(e => e.isDirectory())
        .sort((a, b) => a.name.localeCompare(b.name))

    const sources = []
    for (const entry of entries) {
        const dir = path.join(srcDir, entry.name)
        const mainFile = path.join(dir, `${entry.name}.ts`)
        if (!fs.existsSync(mainFile)) continue

        let domain = null
        const allHosts = new Set()
        const tsFiles = fs.readdirSync(dir).filter(f => f.endsWith('.ts')).sort()
        for (const file of tsFiles) {
            const content = fs.readFileSync(path.join(dir, file), 'utf8')
            if (!domain) {
                const match = content.match(DOMAIN_RE) || content.match(DOMAINS_ARR_RE)
                if (match && match[1]) domain = match[1]
            }
            const urlMatches = content.match(HTTPS_URL_RE) ?? []
            for (const u of urlMatches) {
                const host = normalizeHost(u)
                if (host) allHosts.add(host)
            }
        }
        const mainHost = normalizeHost(domain || '')
        allHosts.delete(mainHost)
        sources.push({ id: entry.name, domain, extraHosts: allHosts })
    }
    return sources
}

async function fetchIndex() {
    let res
    try {
        res = await fetch(INDEX_URL, {
            method: 'GET',
            redirect: 'follow',
            signal: AbortSignal.timeout(20000),
            headers: { 'User-Agent': MOBILE_SAFARI_UA }
        })
    } catch (err) {
        console.error(`Gagal mengambil index Keiyoushi: ${err?.message || err}`)
        process.exit(2)
    }

    if (!res.ok) {
        console.error(`Gagal mengambil index Keiyoushi: HTTP ${res.status}`)
        process.exit(2)
    }

    let data
    try {
        data = await res.json()
    } catch (err) {
        console.error(`Format index Keiyoushi tidak valid (bukan JSON): ${err?.message || err}`)
        process.exit(2)
    }

    const extensions = data?.extensionList?.extensions
    if (!Array.isArray(extensions)) {
        console.error('Format index Keiyoushi tidak sesuai: extensionList.extensions bukan array')
        process.exit(2)
    }

    return extensions
}

async function resolveRedirect(url) {
    try {
        const res = await fetch(url, {
            method: 'GET',
            redirect: 'follow',
            signal: AbortSignal.timeout(15000),
            headers: { 'User-Agent': MOBILE_SAFARI_UA }
        })
        if (res.body && typeof res.body.cancel === 'function') {
            res.body.cancel().catch(() => {})
        }
        return { finalUrl: res.url || url, finalHost: normalizeHost(res.url || url), code: null }
    } catch (err) {
        return { finalUrl: null, finalHost: '', code: errorCode(err) }
    }
}

function collectCandidates(indexBySuffix, allowNsfw) {
    const shipped = new Set(Object.values(PACKAGE_MAP))
    const candidates = []

    for (const [suffix, { ext, idSources }] of indexBySuffix.entries()) {
        if (!suffix.startsWith('id.')) continue
        if (shipped.has(suffix)) continue
        const warning = String(ext.contentWarning ?? '')
        if (!allowNsfw && warning === 'CONTENT_WARNING_NSFW') continue

        for (const s of idSources) {
            candidates.push({
                name: String(s.name || ext.name || suffix),
                homeUrl: String(s.homeUrl || ''),
                host: normalizeHost(String(s.homeUrl || '')),
                warning: warning || 'UNKNOWN',
                suffix
            })
        }
    }

    candidates.sort((a, b) => a.name.localeCompare(b.name))
    return candidates
}

function buildDomainsMarkdown(results, indexBySuffix) {
    const kiryuuExt = indexBySuffix.get('id.kiryuu')?.ext
    const kiryuuSample = kiryuuExt ? {
        name: kiryuuExt.name,
        packageName: kiryuuExt.packageName,
        versionName: kiryuuExt.versionName,
        sources: kiryuuExt.sources
    } : null

    const localRows = results.map(r => {
        const localCell = r.ourHost ? `\`${r.ourHost}\`` : '-'
        const indexCell = r.indexHost ? `\`${r.indexHost}\`` : '-'
        const pkgCell = r.suffix ? `\`${r.suffix}\`` : '-'
        const resCell = (r.tableResult || r.line || `${r.status} (${r.detail})`).replace(/\|/g, '/')
        return `| ${r.id} | ${localCell} | ${indexCell} | ${pkgCell} | ${resCell} |`
    }).join('\n')

    const candidates = collectCandidates(indexBySuffix, false)
    const newRows = candidates.map(c => {
        const nameCell = c.name.replace(/\|/g, '/')
        const domainCell = c.host ? `\`${c.host}\`` : '-'
        return `| ${nameCell} | ${domainCell} | ${contentLabel(c.warning)} | \`${c.suffix}\` |`
    }).join('\n')

    const lines = [
        '# Domain source',
        '',
        'Situs komik Indonesia sering pindah domain. Acuan untuk alamat terbaru adalah index Keiyoushi, repo extension Mihon yang aktif diperbarui:',
        '',
        INDEX_URL,
        '',
        '## Cara cek',
        '',
        '```bash',
        '# Cek domain semua source di repo ini',
        'npm run domains',
        '',
        '# Lihat source Indonesia yang belum ada di repo ini',
        'npm run domains -- --new',
        '',
        '# Tulis ulang file DOMAINS.md dari index terbaru',
        'npm run domains -- --write',
        '```',
        '',
        'Kalau mau mengecek manual dari file index di atas, buka entri di dalam `sources` yang memiliki `"language": "id"` lalu baca nilai `homeUrl`.',
        ''
    ]

    if (kiryuuSample) {
        lines.push('Contoh potongan JSON untuk Kiryuu dari index:', '', '```json', JSON.stringify(kiryuuSample, null, 2), '```', '')
    }

    lines.push(
        '## Source di repo ini',
        '',
        '| Source | Domain kita | Domain di Keiyoushi | Paket | Hasil |',
        '|--------|-------------|---------------------|-------|-------|',
        localRows,
        '',
        '## Belum ada di repo ini',
        '',
        '| Nama | Domain | Konten | Paket |',
        '|------|--------|--------|-------|',
        newRows,
        '',
        `Dibuat otomatis dengan npm run domains -- --write pada ${formatDateId(Date.now())}. Jangan diedit manual.`,
        ''
    )

    return lines.join('\n')
}

;(async () => {
    const extensions = await fetchIndex()
    const indexBySuffix = new Map()

    for (const ext of extensions) {
        const pkg = String(ext?.packageName ?? '')
        if (!pkg.startsWith(PKG_PREFIX)) continue
        const suffix = pkg.slice(PKG_PREFIX.length)
        const idSources = (Array.isArray(ext.sources) ? ext.sources : [])
            .filter(s => s?.language === 'id' && s?.homeUrl)
        if (idSources.length === 0) continue
        indexBySuffix.set(suffix, { ext, idSources })
    }

    const srcDir = path.join(__dirname, '..', 'src')
    const localSources = readLocalSources(srcDir)

    let hasIssue = false
    const tasks = localSources.map(async (src) => {
        const ourHost = normalizeHost(src.domain || '')

        if (SKIP_NOTES[src.id]) {
            return {
                id: src.id,
                status: 'SKIP',
                detail: SKIP_NOTES[src.id],
                ourHost,
                indexHost: '',
                suffix: '',
                tableResult: `SKIP (${SKIP_NOTES[src.id]})`
            }
        }

        const suffix = PACKAGE_MAP[src.id]
        if (!suffix) {
            return {
                id: src.id,
                status: 'SKIP',
                detail: 'belum ada di PACKAGE_MAP',
                ourHost,
                indexHost: '',
                suffix: '',
                tableResult: 'SKIP (belum ada di PACKAGE_MAP)'
            }
        }

        const entry = indexBySuffix.get(suffix)
        if (!entry) {
            return {
                id: src.id,
                status: 'HILANG',
                detail: `paket ${suffix} tidak ada di index`,
                ourHost,
                indexHost: '',
                suffix,
                tableResult: `HILANG (paket ${suffix} tidak ada di index)`
            }
        }

        const primaryIndexHost = normalizeHost(entry.idSources[0].homeUrl)
        if (!ourHost) {
            return {
                id: src.id,
                status: 'BEDA',
                detail: 'domain lokal tidak ditemukan di src/',
                ourHost: '',
                indexHost: primaryIndexHost,
                suffix,
                tableResult: 'BEDA (domain lokal tidak ditemukan di src/)'
            }
        }

        const matched = entry.idSources.find(s => normalizeHost(s.homeUrl) === ourHost)
        if (matched) {
            return {
                id: src.id,
                status: 'OK',
                ourHost,
                indexHost: ourHost,
                suffix,
                line: `OK (${ourHost})`,
                tableResult: 'OK'
            }
        }

        const fallbackMatch = entry.idSources.find(s => src.extraHosts.has(normalizeHost(s.homeUrl)))
        if (fallbackMatch) {
            const fallbackHost = normalizeHost(fallbackMatch.homeUrl)
            return {
                id: src.id,
                status: 'OK',
                ourHost,
                indexHost: fallbackHost,
                suffix,
                line: `OK (index memakai cadangan kita: ${fallbackHost})`,
                tableResult: `OK (index memakai cadangan kita: ${fallbackHost})`
            }
        }

        const idxSource = entry.idSources[0]
        const indexHost = normalizeHost(idxSource.homeUrl)
        const redir = await resolveRedirect(idxSource.homeUrl)

        if (redir.finalHost && redir.finalHost === ourHost) {
            return {
                id: src.id,
                status: 'OK',
                ourHost,
                indexHost,
                suffix,
                line: `OK (index masih ${indexHost})`,
                tableResult: `OK (index masih ${indexHost})`
            }
        }

        if (redir.code) {
            return {
                id: src.id,
                status: 'CEK MANUAL',
                ourHost,
                indexHost,
                suffix,
                line: `CEK MANUAL (lokal: ${ourHost}, index: ${indexHost}, tidak bisa dibuka dari sini: ${redir.code})`,
                tableResult: `CEK MANUAL (tidak bisa dibuka dari sini: ${redir.code})`
            }
        }

        return {
            id: src.id,
            status: 'BEDA',
            ourHost,
            indexHost,
            suffix,
            line: `BEDA (lokal: ${ourHost}, index: ${indexHost}, tujuan: ${redir.finalHost})`,
            tableResult: `BEDA (tujuan: ${redir.finalHost})`
        }
    })

    const results = await Promise.all(tasks)
    const pad = Math.max(...results.map(r => r.id.length), 12)

    for (const r of results) {
        if (r.status === 'BEDA' || r.status === 'HILANG') hasIssue = true
        const text = r.line || `${r.status} (${r.detail})`
        console.log(`${r.id.padEnd(pad)}  ${text}`)
    }

    if (showNew) {
        const candidates = collectCandidates(indexBySuffix, includeNsfw)
        console.log(`\nSource Indonesia baru di Keiyoushi (${candidates.length}):`)
        for (const c of candidates) {
            console.log(`- ${c.name} | ${c.homeUrl} | ${c.warning}`)
        }
    }

    if (writeDoc) {
        const outPath = path.join(__dirname, '..', 'DOMAINS.md')
        fs.writeFileSync(outPath, buildDomainsMarkdown(results, indexBySuffix))
        console.log(`\n${outPath}`)
    }

    process.exit(hasIssue ? 1 : 0)
})()
