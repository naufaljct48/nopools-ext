import { Request } from '@paperback/types'

export const BASE_URL = 'https://bacakomik.cx'

export const createRequestObject = (requestObj: any): Request => {
    const url: string = requestObj?.url ?? ''
    const isImage = /\.(png|jpe?g|webp|gif|avif)$/i.test(url.split('?')[0] ?? '')

    const headers: Record<string, string> = {
        'Accept': isImage
            ? 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8'
            : 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Referer': `${BASE_URL}/`,
        'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7'
    }

    return App.createRequest({
        method: 'GET',
        ...requestObj,
        headers: {
            ...headers,
            ...(requestObj.headers ?? {})
        }
    })
}

export const normalizeUrl = (url: string, stripQuery = false): string => {
    let trimmed = String(url ?? '').trim()
    if (!trimmed || /^data:/i.test(trimmed)) return ''
    if (stripQuery) {
        trimmed = trimmed.split('?')[0] ?? ''
    }
    if (!trimmed) return ''
    if (trimmed.startsWith('http://')) return `https://${trimmed.slice('http://'.length)}`
    if (trimmed.startsWith('https://')) return trimmed
    if (trimmed.startsWith('//')) return `https:${trimmed}`
    if (trimmed.startsWith('/')) return `${BASE_URL}${trimmed}`
    return `${BASE_URL}/${trimmed}`
}

export const parseStatus = (status: string): string => {
    switch (String(status ?? '').trim().toLowerCase()) {
        case 'berjalan':
        case 'ongoing':
        case 'publishing':
            return 'Ongoing'
        case 'tamat':
        case 'completed':
        case 'complete':
        case 'finished':
            return 'Completed'
        case 'hiatus':
            return 'Hiatus'
        case 'dropped':
        case 'cancelled':
            return 'Dropped'
        default:
            return 'Unknown'
    }
}

const MONTH_MAP: Record<string, number> = {
    jan: 0, januari: 0, january: 0,
    feb: 1, februari: 1, february: 1,
    mar: 2, maret: 2, march: 2,
    apr: 3, april: 3,
    may: 4, mei: 4,
    jun: 5, juni: 5, june: 5,
    jul: 6, juli: 6, july: 6,
    aug: 7, agu: 7, agustus: 7, august: 7,
    sep: 8, sept: 8, september: 8,
    oct: 9, okt: 9, oktober: 9, october: 9,
    nov: 10, november: 10,
    dec: 11, des: 11, desember: 11, december: 11
}

export const parseIndonesianDate = (raw: string): Date => {
    const text = String(raw ?? '').replace(/\s+/g, ' ').trim()
    if (!text) return new Date()

    const relMatch = text.match(/(\d+)\s+(detik|menit|jam|hari|minggu|bulan|tahun)\s+(?:yang\s+)?lalu/i)
    if (relMatch && relMatch[1] && relMatch[2]) {
        const amount = Number(relMatch[1])
        const unit = relMatch[2].toLowerCase()
        const unitMs: Record<string, number> = {
            detik: 1000,
            menit: 60 * 1000,
            jam: 60 * 60 * 1000,
            hari: 24 * 60 * 60 * 1000,
            minggu: 7 * 24 * 60 * 60 * 1000,
            bulan: 30 * 24 * 60 * 60 * 1000,
            tahun: 365 * 24 * 60 * 60 * 1000
        }
        const factor = unitMs[unit]
        if (factor) return new Date(Date.now() - amount * factor)
    }

    // Parse "MMM d, yyyy" (e.g. "Dec 18, 2026" or "Okt 5, 2025") explicitly for JSC compatibility
    const mdyMatch = text.match(/^([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})$/)
    if (mdyMatch && mdyMatch[1] && mdyMatch[2] && mdyMatch[3]) {
        const month = MONTH_MAP[mdyMatch[1].toLowerCase()]
        if (month !== undefined) {
            return new Date(Number(mdyMatch[3]), month, Number(mdyMatch[2]))
        }
    }

    const fallback = new Date(text)
    if (!isNaN(fallback.getTime())) return fallback
    return new Date()
}

export const buildDaftarUrl = (page: number, params: Array<[string, string]>): string => {
    const qsParts: string[] = []
    for (const [key, value] of params) {
        if (!value) continue
        qsParts.push(`${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    }
    const qs = qsParts.join('&')
    const basePath = page > 1 ? `/daftar-komik/page/${page}/` : '/daftar-komik/'
    return `${BASE_URL}${basePath}${qs ? `?${qs}` : ''}`
}
