import { Request } from '@paperback/types'
import { decode as decodeHTMLEntity } from 'html-entities'

export const BASE_URL = 'https://komiku.to'
export const API_URL = `${BASE_URL}/api`

export const createRequestObject = (requestObj: any): Request => {
    const url = String(requestObj?.url ?? '')
    const isImage = /\.(png|jpe?g|webp|gif|avif)$/i.test(url.split('?')[0] ?? '') ||
        url.includes('image.komiku.to')

    const headers: Record<string, string> = {
        'Accept': isImage
            ? 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8'
            : 'application/json, text/plain, */*',
        'Referer': `${BASE_URL}/`,
        ...(isImage ? {} : { 'Origin': BASE_URL }),
        'Accept-Language': 'en-US,en;q=0.9,id;q=0.8'
    }

    return App.createRequest({
        method: 'GET',
        ...requestObj,
        headers: {
            ...headers,
            ...(requestObj?.headers ?? {})
        }
    })
}

export const normalizeUrl = (url: any): string => {
    const trimmed = String(url ?? '').trim()
    if (!trimmed) return ''
    if (trimmed.startsWith('http://')) return `https://${trimmed.slice('http://'.length)}`
    if (trimmed.startsWith('https://')) return trimmed
    if (trimmed.startsWith('//')) return `https:${trimmed}`
    if (trimmed.startsWith('/')) return `${BASE_URL}${trimmed}`
    return `${BASE_URL}/${trimmed}`
}

export const pickThumbnail = (thumbnail: any): string => {
    if (!thumbnail) return ''
    if (typeof thumbnail === 'string') return normalizeUrl(thumbnail)

    const variants = thumbnail.variants
    if (variants && typeof variants === 'object') {
        let bestUrl = ''
        let bestWidth = -1
        for (const [key, val] of Object.entries(variants)) {
            if (typeof val !== 'string' || !val.trim()) continue
            const widthMatch = key.match(/(\d+)/)
            const width = widthMatch?.[1] ? parseInt(widthMatch[1], 10) : 0
            if (width > bestWidth) {
                bestWidth = width
                bestUrl = val
            }
        }
        if (bestUrl) return normalizeUrl(bestUrl)
    }

    return normalizeUrl(thumbnail.url || thumbnail.src || '')
}

export const cleanText = (raw: any): string => {
    const str = String(raw ?? '')
    if (!str) return ''
    return decodeHTMLEntity(
        str
            .replace(/<br\s*\/?>/gi, '\n')
            .replace(/<\/(p|div)>/gi, '\n')
            .replace(/<[^>]+>/g, '')
    )
        .replace(/[ \t]+\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim()
}

export const parseStatus = (status: any): string => {
    const raw = typeof status === 'object' ? (status?.slug ?? status?.name ?? '') : status
    switch (String(raw ?? '').toLowerCase().trim()) {
        case 'ongoing':
        case 'berlangsung':
            return 'Ongoing'
        case 'completed':
        case 'end':
        case 'tamat':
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

export const parseTimestamp = (val: any): Date => {
    if (typeof val === 'number' && val > 0) {
        return new Date(val > 1e12 ? val : val * 1000)
    }
    if (typeof val === 'string' && val.trim()) {
        const date = new Date(val)
        if (!isNaN(date.getTime())) return date
    }
    return new Date()
}

// Keep the legacy "<slug>-chapter-<n>" id shape (with "." replaced by "-") so read markers survive the rewrite
export const buildChapterId = (mangaId: string, chapterNumber: number | string): string => {
    const numPart = String(chapterNumber).trim().replace(/\./g, '-')
    return `${mangaId}-chapter-${numPart}`
}

export const extractChapterNumber = (chapterId: string): string => {
    const cleaned = chapterId.trim().replace(/\/+$/, '')
    const match = cleaned.match(/(?:^|-)chapter-(\d+)(?:[-.](\d+))?$/i)
    if (!match?.[1]) {
        throw new Error(`Invalid chapterId format: ${chapterId}`)
    }
    const intPart = String(parseInt(match[1], 10))
    return match[2] !== undefined ? `${intPart}.${match[2]}` : intPart
}
