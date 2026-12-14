import { Request } from '@paperback/types'
import { decode as decodeHTMLEntity } from 'html-entities'

export const BASE_URL = 'https://komiknesia.cc'

export const isImageUrl = (url: string): boolean => {
    const cleanUrl = (url.split('?')[0] ?? url).toLowerCase()
    return /\.(png|jpe?g|webp|gif|avif)$/i.test(cleanUrl) ||
        url.includes('cdn.komiknesia.cc') ||
        url.includes('cdn.hatsu.id') ||
        url.includes('cvr.voratoon.id') ||
        url.includes('img.mangaku.top')
}

export const imageReferer = (url: string): string => {
    if (url.includes('komiknesia.cc')) {
        return `${BASE_URL}/`
    }
    const origin = url.match(/^https?:\/\/[^/]+/)?.[0]
    return origin ? `${origin}/` : `${BASE_URL}/`
}

export const normalizeUrl = (url: string): string => {
    const trimmed = url.trim()
    if (!trimmed) return ''
    if (trimmed.startsWith('//')) return `https:${trimmed}`
    if (trimmed.startsWith('/')) return `${BASE_URL}${trimmed}`
    return trimmed
}

export const createRequestObject = (requestObj: any): Request => {
    const url = String(requestObj.url ?? '')
    const headers: Record<string, string> = isImageUrl(url)
        ? {
            'Accept': 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
            'Referer': imageReferer(url)
        }
        : {
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Referer': `${BASE_URL}/`
        }

    return App.createRequest({
        ...requestObj,
        headers: {
            ...headers,
            ...(requestObj.headers ?? {})
        }
    })
}

export const parseStatus = (status: string): string => {
    const normalized = status.trim().toLowerCase()
    if (normalized.includes('ongoing') || normalized.includes('berlangsung')) return 'Ongoing'
    if (normalized.includes('tamat') || normalized.includes('complete')) return 'Completed'
    if (normalized.includes('hiatus')) return 'Hiatus'
    if (normalized.includes('drop')) return 'Dropped'
    return 'Unknown'
}

export const stripHtml = (html: string): string => {
    if (!html) return ''
    const withBreaks = html
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/(p|div|li|h[1-6])>/gi, '\n')
        .replace(/<[^>]*>/g, '')
    return decodeHTMLEntity(withBreaks)
        .replace(/\r/g, '')
        .replace(/[ \t]+\n/g, '\n')
        .replace(/\n[ \t]+/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim()
}

const MONTH_MAP: Record<string, number> = {
    jan: 0, januari: 0, january: 0,
    feb: 1, februari: 1, february: 1,
    mar: 2, maret: 2, march: 2,
    apr: 3, april: 3,
    mei: 4, may: 4,
    jun: 5, juni: 5, june: 5,
    jul: 6, juli: 6, july: 6,
    agu: 7, ags: 7, agustus: 7, aug: 7, august: 7,
    sep: 8, sept: 8, september: 8,
    okt: 9, oktober: 9, oct: 9, october: 9,
    nov: 10, november: 10,
    des: 11, desember: 11, dec: 11, december: 11
}

export const parseIndonesianDate = (raw: string): Date => {
    const text = raw.trim()
    if (!text) return new Date()

    // ISO date string
    if (/^\d{4}-\d{2}-\d{2}/.test(text)) {
        const parsed = new Date(text)
        if (!isNaN(parsed.getTime())) return parsed
    }

    // Standard "14 Des 2026" / "7 Agu 2026"
    const dmy = text.match(/(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})/)
    if (dmy) {
        const day = parseInt(dmy[1] ?? '', 10)
        const monthKey = (dmy[2] ?? '').toLowerCase()
        const year = parseInt(dmy[3] ?? '', 10)
        const month = MONTH_MAP[monthKey]
        if (!isNaN(day) && !isNaN(year) && month !== undefined) {
            return new Date(Date.UTC(year, month, day))
        }
    }

    // Relative time (Indonesian)
    const lower = text.toLowerCase()
    const now = Date.now()
    if (lower.includes('baru saja')) return new Date(now)
    if (lower.includes('kemarin')) return new Date(now - 86400000)

    const rel = lower.match(/(\d+)\s*(detik|dtk|menit|mnt|jam|hari|hr|minggu|mgg|bulan|bln|tahun|thn)/)
    if (rel) {
        const amount = parseInt(rel[1] ?? '0', 10)
        const unit = rel[2] ?? ''
        const msPerUnit: Record<string, number> = {
            detik: 1000, dtk: 1000,
            menit: 60000, mnt: 60000,
            jam: 3600000,
            hari: 86400000, hr: 86400000,
            minggu: 604800000, mgg: 604800000,
            bulan: 2592000000, bln: 2592000000,
            tahun: 31536000000, thn: 31536000000
        }
        const factor = msPerUnit[unit]
        if (factor) return new Date(now - amount * factor)
    }

    const fallback = new Date(text)
    return isNaN(fallback.getTime()) ? new Date() : fallback
}
