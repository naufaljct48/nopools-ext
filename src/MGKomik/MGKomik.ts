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
import { BASE_URL, buildQueryString, createRequestObject } from './MGKomikHelper'
import {
    parseBrowseList,
    parseChapterDetails,
    parseChapterList,
    parseMangaDetails,
    parseSearchTags
} from './MGKomikParser'

interface BrowseResponse {
    html?: string
    page?: number
    pages?: number
    total?: number
}

const getTagValues = (query: SearchRequest, prefix: string): string[] => {
    const tags = (query as any)?.includedTags as Array<{ id: string }> | undefined
    if (!Array.isArray(tags)) return []
    const out: string[] = []
    for (const tag of tags) {
        const val = String(tag?.id ?? '')
        if (val.startsWith(prefix)) out.push(val.slice(prefix.length))
    }
    return out
}

export const MGKomikInfo: SourceInfo = {
    version: '1.0.0',
    name: 'MG Komik',
    description: 'Baca manga, manhwa, dan manhua bahasa Indonesia dari MG Komik.',
    author: 'NaufalJCT48',
    authorWebsite: 'https://github.com/naufaljct48',
    icon: 'icon.png',
    contentRating: ContentRating.MATURE,
    websiteBaseURL: BASE_URL,
    intents: SourceIntents.MANGA_CHAPTERS | SourceIntents.HOMEPAGE_SECTIONS | SourceIntents.CLOUDFLARE_BYPASS_REQUIRED | SourceIntents.SETTINGS_UI,
    sourceTags: [
        {
            text: 'Indonesia',
            type: BadgeColor.GREY
        }
    ]
}

export class MGKomik extends Source {
    requestManager = App.createRequestManager({
        requestsPerSecond: 4,
        requestTimeout: 15000,
        interceptor: {
            interceptRequest: async (request: Request): Promise<Request> => {
                const isImage = /\.(png|jpe?g|webp|gif|avif)$/i.test((request.url || '').split('?')[0] ?? '')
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

    private async fetchText(pathAndQuery: string): Promise<string> {
        const req = createRequestObject({ url: `${BASE_URL}${pathAndQuery}` })
        const res = await this.requestManager.schedule(req, 1)
        if (res.status === 403 || res.status === 503) {
            throw new Error(`CLOUDFLARE BYPASS ERROR:\nPlease go to the homepage of <${BASE_URL}> and press the cloud icon.`)
        }
        if (res.status === 404) {
            throw new Error(`Not found (404): ${pathAndQuery}`)
        }
        if (res.status >= 400) {
            throw new Error(`HTTP ${res.status} for ${pathAndQuery}`)
        }
        return String(res.data ?? '')
    }

    private async fetchBrowse(params: Array<[string, string]>): Promise<BrowseResponse> {
        const qs = buildQueryString(params)
        const raw = await this.fetchText(`/api/browse${qs ? `?${qs}` : ''}`)
        return JSON.parse(raw) as BrowseResponse
    }

    override async getMangaDetails(mangaId: string): Promise<SourceManga> {
        const html = await this.fetchText(`/komik/${mangaId}/`)
        return parseMangaDetails(html, mangaId)
    }

    override async getChapters(mangaId: string): Promise<Chapter[]> {
        const html = await this.fetchText(`/komik/${mangaId}/`)
        return parseChapterList(html, mangaId)
    }

    override async getChapterDetails(mangaId: string, chapterId: string): Promise<ChapterDetails> {
        const html = await this.fetchText(`/komik/${mangaId}/${chapterId}/`)
        return parseChapterDetails(html, mangaId, chapterId)
    }

    override async getHomePageSections(sectionCallback: (section: HomeSection) => void): Promise<void> {
        const sections: Array<{
            params: Array<[string, string]>
            limit?: number
            section: HomeSection
        }> = [
            {
                params: [['order', 'trending'], ['page', '1']],
                limit: 12,
                section: App.createHomeSection({
                    id: 'featured',
                    title: 'Featured',
                    type: HomeSectionType.featured,
                    containsMoreItems: false
                })
            },
            {
                params: [['tag', 'project'], ['order', 'latest'], ['page', '1']],
                section: App.createHomeSection({
                    id: 'project',
                    title: 'Project Update',
                    type: HomeSectionType.singleRowNormal,
                    containsMoreItems: true
                })
            },
            {
                params: [['order', 'latest'], ['page', '1']],
                section: App.createHomeSection({
                    id: 'latest_update',
                    title: 'Latest Updates',
                    type: HomeSectionType.singleRowNormal,
                    containsMoreItems: true
                })
            },
            {
                params: [['order', 'new'], ['page', '1']],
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
                const data = await this.fetchBrowse(item.params)
                const parsed = parseBrowseList(data.html ?? '')
                item.section.items = item.limit ? parsed.slice(0, item.limit) : parsed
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
        const html = await this.fetchText('/search/')
        return parseSearchTags(html)
    }

    override async getSearchResults(query: SearchRequest, metadata: any): Promise<PagedResults> {
        const page = Number(metadata?.page ?? 1)
        const q = query.title?.trim() ?? ''
        const genres = getTagValues(query, 'genre:')
        const types = getTagValues(query, 'type:')
        const status = getTagValues(query, 'status:')[0] ?? ''
        const order = getTagValues(query, 'order:')[0] ?? ''

        const params: Array<[string, string]> = [['page', String(page)]]
        if (q) params.push(['q', q])
        if (genres.length > 0) params.push(['genres', genres.join(',')])
        if (types.length > 0) params.push(['types', types.join(',')])
        if (status) params.push(['status', status])
        if (order) params.push(['order', order])
        else if (!q) params.push(['order', 'latest'])

        const data = await this.fetchBrowse(params)
        const results = parseBrowseList(data.html ?? '')
        const currentPage = Number(data.page ?? page)
        const totalPages = Number(data.pages ?? 0)
        const hasMore = currentPage < totalPages

        return App.createPagedResults({
            results,
            metadata: hasMore ? { page: currentPage + 1 } : undefined
        })
    }

    override async getViewMoreItems(homepageSectionId: string, metadata: any): Promise<PagedResults> {
        const page = Number(metadata?.page ?? 1)
        let params: Array<[string, string]>

        switch (homepageSectionId) {
            case 'project':
                params = [['tag', 'project'], ['order', 'latest'], ['page', String(page)]]
                break
            case 'latest_update':
                params = [['order', 'latest'], ['page', String(page)]]
                break
            case 'new_comics':
                params = [['order', 'new'], ['page', String(page)]]
                break
            default:
                throw new Error(`View more not supported for section: ${homepageSectionId}`)
        }

        const data = await this.fetchBrowse(params)
        const results = parseBrowseList(data.html ?? '')
        const currentPage = Number(data.page ?? page)
        const totalPages = Number(data.pages ?? 0)
        const hasMore = currentPage < totalPages

        return App.createPagedResults({
            results,
            metadata: hasMore ? { page: currentPage + 1 } : undefined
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

    override getCloudflareBypassRequest(): Request {
        return App.createRequest({
            url: `${BASE_URL}/`,
            method: 'GET',
            headers: {
                'referer': `${BASE_URL}/`,
                'origin': `${BASE_URL}/`
            }
        })
    }

    override getMangaShareUrl(mangaId: string): string {
        return `${BASE_URL}/komik/${mangaId}/`
    }
}
