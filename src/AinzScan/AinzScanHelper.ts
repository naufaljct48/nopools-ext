import { Request } from '@paperback/types'

export const BASE_URL = 'https://v1.ainzscans.uk'
export const PORTAL_URL = 'https://www.ainzscans.net/'

export const createRequestObject = (requestObj: any, baseUrl: string = BASE_URL): Request => {
    const url: string = requestObj?.url ?? ''
    const isImage = /\.(png|jpe?g|webp|gif|avif)$/i.test(url.split('?')[0] ?? '')

    const headers: Record<string, string> = {
        'Accept': isImage
            ? 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8'
            : 'application/json, text/plain, */*',
        'Referer': `${baseUrl}/`,
        ...(isImage ? {} : { 'Origin': baseUrl }),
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

export const normalizeUrl = (url: string, baseUrl: string = BASE_URL): string => {
    const trimmed = String(url ?? '').trim()
    if (!trimmed) return ''
    const absolute = trimmed.startsWith('http://')
        ? `https://${trimmed.slice('http://'.length)}`
        : trimmed.startsWith('//')
            ? `https:${trimmed}`
            : trimmed
    const match = absolute.match(/^https:\/\/([^/]+)(\/api\/uploads\/.*)$/i)
    if (match?.[1] && match[2] && match[1].toLowerCase().includes('ainzscans')) {
        return `${baseUrl}${match[2]}`
    }
    if (absolute.startsWith('https://')) return absolute
    if (trimmed.startsWith('/uploads/')) return `${baseUrl}/api${trimmed}`
    if (trimmed.startsWith('/')) return `${baseUrl}${trimmed}`
    return `${baseUrl}/${trimmed}`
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
    const d = new Date(dateStr)
    return isNaN(d.getTime()) ? new Date() : d
}

export const stripHtml = (raw: string): string => {
    if (!raw) return ''
    return raw
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/(p|div|li|h[1-6])>/gi, '\n')
        .replace(/<(p|div|li|h[1-6])(?:\s[^>]*)?>/gi, '')
        .replace(/<[^>]+>/g, '')
        .replace(/&nbsp;/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#0?39;|&apos;/g, "'")
        .replace(/\n{3,}/g, '\n\n')
        .trim()
}
