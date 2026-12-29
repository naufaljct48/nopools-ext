import { Request } from '@paperback/types'

export const BASE_URL = 'https://one.mgkomik.to'

export const createRequestObject = (requestObj: any): Request => {
    const url: string = requestObj?.url ?? ''
    const isImage = /\.(png|jpe?g|webp|gif|avif)$/i.test(url.split('?')[0] ?? '')
    const isApi = url.includes('/api/')

    const headers: Record<string, string> = {
        'Accept': isImage
            ? 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8'
            : (isApi ? 'application/json, text/plain, */*' : 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'),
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

export const normalizeUrl = (url: string): string => {
    const trimmed = String(url ?? '').trim()
    if (!trimmed || trimmed.startsWith('data:')) return ''
    if (trimmed.startsWith('http://')) return `https://${trimmed.slice('http://'.length)}`
    if (trimmed.startsWith('https://')) return trimmed
    if (trimmed.startsWith('//')) return `https:${trimmed}`
    if (trimmed.startsWith('/')) return `${BASE_URL}${trimmed}`
    return `${BASE_URL}/${trimmed}`
}

export const parseStatus = (status: string): string => {
    switch (String(status ?? '').trim().toLowerCase()) {
        case 'ongoing':
        case 'publishing':
        case 'berjalan':
            return 'Ongoing'
        case 'completed':
        case 'complete':
        case 'tamat':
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

export const parseIsoDate = (raw: string): Date => {
    const trimmed = String(raw ?? '').trim()
    if (trimmed) {
        const parsed = new Date(trimmed)
        if (!isNaN(parsed.getTime())) return parsed
    }
    return new Date()
}

export const buildQueryString = (params: Array<[string, string]>): string => {
    const parts: string[] = []
    for (const [key, value] of params) {
        if (!value) continue
        parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    }
    return parts.join('&')
}
