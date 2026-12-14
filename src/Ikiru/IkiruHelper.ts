import { Request } from '@paperback/types'
import { decode as decodeHTMLEntity } from 'html-entities'

export const WEBSITE_BASE = 'https://v1.ikiru.ws'
export const PORTAL_URL = 'https://ikiru.to/'

export const createRequestObject = (requestObj: any, baseUrl: string = WEBSITE_BASE): Request => {
    const isImage = /\.(png|jpe?g|webp|gif|avif)$/i.test((requestObj.url || '').split('?')[0] ?? '')
    const isApi = /\/api\//i.test(requestObj.url || '')

    const headers: Record<string, string> = {
        'Accept': isApi
            ? 'application/json, text/plain, */*'
            : isImage
                ? 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8'
                : 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Referer': `${baseUrl}/`,
        'Origin': baseUrl,
        'Accept-Language': 'en-US,en;q=0.9,id;q=0.8',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36'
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

export const normalizeUrl = (url: string, baseUrl: string = WEBSITE_BASE): string => {
    const trimmed = String(url ?? '').trim()
    if (!trimmed) return ''
    if (trimmed.startsWith('http://')) return `https://${trimmed.slice('http://'.length)}`
    if (trimmed.startsWith('https://')) return trimmed
    if (trimmed.startsWith('//')) return `https:${trimmed}`
    if (trimmed.startsWith('/')) return `${baseUrl}${trimmed}`
    return `${baseUrl}/${trimmed}`
}

export const stripHtml = (raw: string): string => {
    if (!raw) return ''
    const cleaned = raw
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/(p|div|li|h[1-6])>/gi, '\n')
        .replace(/<(p|div|li|h[1-6])(?:\s[^>]*)?>/gi, '')
        .replace(/<[^>]+>/g, '')
    return decodeHTMLEntity(cleaned)
        .replace(/\u00a0/g, ' ')
        .replace(/\n{3,}/g, '\n\n')
        .trim()
}

export const parseStatus = (status: string): string => {
    switch (String(status ?? '').toUpperCase()) {
        case 'ONGOING':
        case 'PUBLISHING': return 'Ongoing'
        case 'COMPLETED':
        case 'FINISHED': return 'Completed'
        case 'HIATUS':
        case 'ON_HOLD': return 'Hiatus'
        case 'CANCELLED':
        case 'DROPPED': return 'Dropped'
        default: return 'Unknown'
    }
}

export const parseDate = (dateStr: string): Date => {
    if (!dateStr) return new Date()
    const normalized = String(dateStr)
        .trim()
        .replace(/^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2})/, '$1T$2')
        .replace(/([+-]\d{2})$/, '$1:00')
    const d = new Date(normalized)
    return isNaN(d.getTime()) ? new Date() : d
}
