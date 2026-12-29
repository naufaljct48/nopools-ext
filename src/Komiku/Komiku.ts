import {
    BadgeColor,
    Chapter,
    ChapterDetails,
    ContentRating,
    HomeSection,
    HomeSectionType,
    PagedResults,
    Request,
    Response,
    SearchRequest,
    Source,
    SourceInfo,
    SourceIntents,
    SourceManga,
    TagSection
} from '@paperback/types'
import * as cheerio from 'cheerio'
import {
    API_URL,
    BASE_URL,
    createRequestObject,
    extractChapterNumber
} from './KomikuHelper'
import {
    parseChapterDetails,
    parseChapterList,
    parseMangaDetails,
    parseMangaList,
    parseSearchTags
} from './KomikuParser'

const DEFAULT_PER_PAGE = 24

const extractSlugFromUrl = (rawUrl: string | undefined): string => {
    const trimmed = String(rawUrl ?? '').trim()
    if (!trimmed) return ''
    const match = trimmed.match(/\/manga\/([^/?#]+)/i)
    return match?.[1]?.trim() ?? ''
}

const getTagValues = (query: SearchRequest, prefix: string): string[] => {
    const tags = (query as any)?.includedTags as Array<{ id: string }> | undefined
    if (!Array.isArray(tags)) return []
    const values: string[] = []
    for (const tag of tags) {
        const val = String(tag?.id ?? '')
        if (val.startsWith(prefix)) values.push(val.slice(prefix.length))
    }
    return values
}

export const KomikuInfo: SourceInfo = {
    version: '2.0.0',
    name: 'Komiku',
    icon: 'icon.png',
    author: 'NaufalJCT48',
    authorWebsite: 'https://github.com/naufaljct48',
    description: 'Baca manga, manhwa, dan manhua bahasa Indonesia dari Komiku.',
    contentRating: ContentRating.MATURE,
    websiteBaseURL: BASE_URL,
    sourceTags: [{ text: 'Indonesia', type: BadgeColor.GREY }],
    intents: SourceIntents.MANGA_CHAPTERS | SourceIntents.HOMEPAGE_SECTIONS | SourceIntents.CLOUDFLARE_BYPASS_REQUIRED | SourceIntents.SETTINGS_UI
}

export class Komiku extends Source {
    private resolvedSlugs = new Map<string, string | null>()

    requestManager = App.createRequestManager({
        requestsPerSecond: 4,
        requestTimeout: 20000,
        interceptor: {
            interceptRequest: async (request: Request): Promise<Request> => {
                const url = request.url || ''
                const isImage = /\.(png|jpe?g|webp|gif|avif)$/i.test(url.split('?')[0] ?? '') ||
                    url.includes('image.komiku.to')

                request.headers = {
                    ...(request.headers ?? {}),
                    'user-agent': await this.requestManager.getDefaultUserAgent(),
                    'Referer': `${BASE_URL}/`,
                    ...(isImage ? { 'Accept': 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8' } : {})
                }
                return request
            },
            interceptResponse: async (response: Response): Promise<Response> => {
                return response
            }
        }
    })

    private async apiGet(pathAndQuery: string): Promise<any> {
        const request = createRequestObject({ url: `${API_URL}${pathAndQuery}` })
        const response = await this.requestManager.schedule(request, 1)
        if (response.status === 403 || response.status === 503) {
            throw new Error(`CLOUDFLARE BYPASS ERROR:\nPlease go to the homepage of <${BASE_URL}> and press the cloud icon.`)
        }
        if (response.status === 404) {
            throw new Error(`Not found (404): ${pathAndQuery}`)
        }
        if (response.status >= 400) {
            throw new Error(`HTTP ${response.status} for ${pathAndQuery}`)
        }
        return typeof response.data === 'string' ? JSON.parse(response.data) : response.data
    }

    // Legacy library ids (e.g. komik-one-piece-indo) 404 on the API but redirect on /manga/<id>;
    // the app follows redirects without exposing the final URL, so read canonical/og:url from HTML.
    private async resolveRedirectedSlug(mangaId: string): Promise<string | null> {
        if (this.resolvedSlugs.has(mangaId)) {
            return this.resolvedSlugs.get(mangaId) ?? null
        }

        const request = createRequestObject({
            url: `${BASE_URL}/manga/${encodeURIComponent(mangaId)}`,
            headers: {
                'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
            }
        })
        const response = await this.requestManager.schedule(request, 1)
        if (response.status === 403 || response.status === 503) {
            throw new Error(`CLOUDFLARE BYPASS ERROR:\nPlease go to the homepage of <${BASE_URL}> and press the cloud icon.`)
        }
        if (response.status >= 400) {
            this.resolvedSlugs.set(mangaId, null)
            return null
        }

        const $ = cheerio.load(String(response.data ?? ''))
        const canonical = $('link[rel="canonical"]').attr('href')
        const ogUrl = $('meta[property="og:url"]').attr('content')
        const resolved = extractSlugFromUrl(canonical) || extractSlugFromUrl(ogUrl)

        if (!resolved || resolved === mangaId) {
            this.resolvedSlugs.set(mangaId, null)
            return null
        }

        this.resolvedSlugs.set(mangaId, resolved)
        return resolved
    }

    private async apiGetForComic(
        mangaId: string,
        buildPath: (slug: string) => string
    ): Promise<{ data: any, slug: string }> {
        const cached = this.resolvedSlugs.get(mangaId)
        const initialSlug = cached ?? mangaId

        try {
            const data = await this.apiGet(buildPath(initialSlug))
            return { data, slug: initialSlug }
        } catch (error) {
            const message = String((error as Error)?.message ?? error)
            if (cached !== undefined || !message.startsWith('Not found (404):')) {
                throw error
            }

            const resolved = await this.resolveRedirectedSlug(mangaId)
            if (!resolved) {
                throw error
            }

            const data = await this.apiGet(buildPath(resolved))
            return { data, slug: resolved }
        }
    }

    override async getMangaDetails(mangaId: string): Promise<SourceManga> {
        const { data } = await this.apiGetForComic(mangaId, slug => `/comics/${encodeURIComponent(slug)}`)
        if (!data?.comic) {
            throw new Error(`Comic not found for mangaId: ${mangaId}`)
        }
        return parseMangaDetails(data.comic, mangaId)
    }

    override async getChapters(mangaId: string): Promise<Chapter[]> {
        const { data, slug } = await this.apiGetForComic(mangaId, s => `/comics/${encodeURIComponent(s)}/chapters`)
        const list = Array.isArray(data?.chapters) ? data.chapters : []
        return parseChapterList(list, slug)
    }

    override async getChapterDetails(mangaId: string, chapterId: string): Promise<ChapterDetails> {
        const chapterNumber = extractChapterNumber(chapterId)
        const { data } = await this.apiGetForComic(
            mangaId,
            slug => `/comics/${encodeURIComponent(slug)}/chapters/${encodeURIComponent(chapterNumber)}/pages`
        )
        return parseChapterDetails(data, mangaId, chapterId)
    }

    override async getHomePageSections(sectionCallback: (section: HomeSection) => void): Promise<void> {
        const sections = [
            {
                path: '/comics?sort=trending&page=1',
                limit: 12,
                section: App.createHomeSection({
                    id: 'featured',
                    title: 'Trending',
                    type: HomeSectionType.featured,
                    containsMoreItems: false
                })
            },
            {
                path: '/comics?sort=latest&page=1',
                limit: 0,
                section: App.createHomeSection({
                    id: 'latest_update',
                    title: 'Latest Update',
                    type: HomeSectionType.singleRowNormal,
                    containsMoreItems: true
                })
            },
            {
                path: '/comics?sort=popular&page=1',
                limit: 0,
                section: App.createHomeSection({
                    id: 'popular',
                    title: 'Popular',
                    type: HomeSectionType.singleRowNormal,
                    containsMoreItems: true
                })
            },
            {
                path: '/comics?sort=new&page=1',
                limit: 0,
                section: App.createHomeSection({
                    id: 'new_comics',
                    title: 'New Comics',
                    type: HomeSectionType.singleRowNormal,
                    containsMoreItems: true
                })
            }
        ]

        for (const item of sections) {
            sectionCallback(item.section)
        }

        for (const item of sections) {
            try {
                const data = await this.apiGet(item.path)
                const parsed = parseMangaList(Array.isArray(data?.items) ? data.items : [])
                item.section.items = item.limit > 0 ? parsed.slice(0, item.limit) : parsed
                sectionCallback(item.section)
            } catch (error) {
                if (String((error as Error)?.message ?? error).includes('CLOUDFLARE BYPASS')) {
                    throw error
                }
                console.log(`Error loading section ${item.section.id}:`, error)
            }
        }
    }

    override async getSearchTags(): Promise<TagSection[]> {
        const data = await this.apiGet('/taxonomies')
        return parseSearchTags(Array.isArray(data) ? data : [])
    }

    override async getSearchResults(query: SearchRequest, metadata: any): Promise<PagedResults> {
        const page = Number(metadata?.page ?? 1)
        const text = query.title?.trim() ?? ''

        let data: any
        if (text) {
            if (text.length < 2) {
                return App.createPagedResults({
                    results: [],
                    metadata: undefined
                })
            }
            data = await this.apiGet(`/search?q=${encodeURIComponent(text)}&page=${page}`)
        } else {
            const genres = getTagValues(query, 'genre:')
            const tipe = getTagValues(query, 'type:')[0]
            const status = getTagValues(query, 'status:')[0]
            const sort = getTagValues(query, 'sort:')[0] || 'latest'

            const params: string[] = [
                `sort=${encodeURIComponent(sort)}`,
                `page=${page}`
            ]
            if (genres.length > 0) params.push(`genre=${genres.map(g => encodeURIComponent(g)).join(',')}`)
            if (tipe) params.push(`tipe=${encodeURIComponent(tipe)}`)
            if (status) params.push(`status=${encodeURIComponent(status)}`)

            data = await this.apiGet(`/comics?${params.join('&')}`)
        }

        const results = parseMangaList(Array.isArray(data?.items) ? data.items : [])
        const perPage = Number(data?.per_page ?? DEFAULT_PER_PAGE)
        const total = Number(data?.total ?? 0)
        const hasMore = page * perPage < total

        return App.createPagedResults({
            results,
            metadata: hasMore ? { page: page + 1 } : undefined
        })
    }

    override async getViewMoreItems(homepageSectionId: string, metadata: any): Promise<PagedResults> {
        const page = Number(metadata?.page ?? 1)
        let sort: string

        switch (homepageSectionId) {
            case 'latest_update':
                sort = 'latest'
                break
            case 'popular':
                sort = 'popular'
                break
            case 'new_comics':
                sort = 'new'
                break
            default:
                throw new Error(`View more not supported for section: ${homepageSectionId}`)
        }

        const data = await this.apiGet(`/comics?sort=${sort}&page=${page}`)
        const results = parseMangaList(Array.isArray(data?.items) ? data.items : [])
        const perPage = Number(data?.per_page ?? DEFAULT_PER_PAGE)
        const total = Number(data?.total ?? 0)
        const hasMore = page * perPage < total

        return App.createPagedResults({
            results,
            metadata: hasMore ? { page: page + 1 } : undefined
        })
    }

    override async getCloudflareBypassRequestAsync(): Promise<Request> {
        return App.createRequest({
            url: `${BASE_URL}/`,
            method: 'GET',
            headers: {
                'referer': `${BASE_URL}/`,
                'origin': `${BASE_URL}/`,
                'user-agent': await this.requestManager.getDefaultUserAgent()
            }
        })
    }

    override getMangaShareUrl(mangaId: string): string {
        return `${BASE_URL}/manga/${mangaId}`
    }
}
