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
import { BASE_URL, buildDaftarUrl, createRequestObject } from './BacaKomikHelper'
import {
    parseChapterDetails,
    parseChapterList,
    parseHomeWidgets,
    parseListPage,
    parseMangaDetails,
    parseSearchTags
} from './BacaKomikParser'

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

export const BacaKomikInfo: SourceInfo = {
    version: '1.0.0',
    name: 'BacaKomik',
    description: 'Baca manga, manhwa, dan manhua bahasa Indonesia dari BacaKomik.',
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

export class BacaKomik extends Source {
    requestManager = App.createRequestManager({
        requestsPerSecond: 4,
        requestTimeout: 15000,
        interceptor: {
            interceptRequest: async (request: Request): Promise<Request> => {
                const isImage = /\.(png|jpe?g|webp|gif|avif)$/i.test((request.url || '').split('?')[0] ?? '')
                request.headers = {
                    ...(request.headers ?? {}),
                    'user-agent': await this.requestManager.getDefaultUserAgent(),
                    // Page image CDN returns 403 unless Referer matches bacakomik.cx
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

    private async fetchHtml(url: string): Promise<string> {
        const req = createRequestObject({ url })
        const res = await this.requestManager.schedule(req, 1)
        const path = url.startsWith(BASE_URL) ? url.slice(BASE_URL.length) : url
        if (res.status === 403 || res.status === 503) {
            throw new Error(`CLOUDFLARE BYPASS ERROR:\nPlease go to the homepage of <${BASE_URL}> and press the cloud icon.`)
        }
        if (res.status === 404) {
            throw new Error(`Not found (404): ${path}`)
        }
        if (res.status >= 400) {
            throw new Error(`HTTP ${res.status} for ${path}`)
        }
        return String(res.data ?? '')
    }

    override async getMangaDetails(mangaId: string): Promise<SourceManga> {
        const html = await this.fetchHtml(`${BASE_URL}/komik/${mangaId}/`)
        return parseMangaDetails(html, mangaId)
    }

    override async getChapters(mangaId: string): Promise<Chapter[]> {
        const html = await this.fetchHtml(`${BASE_URL}/komik/${mangaId}/`)
        return parseChapterList(html, mangaId)
    }

    override async getChapterDetails(mangaId: string, chapterId: string): Promise<ChapterDetails> {
        const html = await this.fetchHtml(`${BASE_URL}/${chapterId}/`)
        return parseChapterDetails(html, mangaId, chapterId)
    }

    override async getHomePageSections(sectionCallback: (section: HomeSection) => void): Promise<void> {
        const popularSection = App.createHomeSection({
            id: 'popular_today',
            title: 'Popular Today',
            type: HomeSectionType.featured,
            containsMoreItems: true
        })
        const latestSection = App.createHomeSection({
            id: 'latest_update',
            title: 'Latest Updates',
            type: HomeSectionType.singleRowNormal,
            containsMoreItems: true
        })
        const newSection = App.createHomeSection({
            id: 'new_comics',
            title: 'New Comics',
            type: HomeSectionType.singleRowNormal,
            containsMoreItems: true
        })

        sectionCallback(popularSection)
        sectionCallback(latestSection)
        sectionCallback(newSection)

        try {
            const homeHtml = await this.fetchHtml(`${BASE_URL}/`)
            const widgets = parseHomeWidgets(homeHtml)
            popularSection.items = widgets.popularToday
            sectionCallback(popularSection)
            latestSection.items = widgets.latestUpdate
            sectionCallback(latestSection)
        } catch (error) {
            if (String((error as Error)?.message ?? error).includes('CLOUDFLARE BYPASS')) {
                throw error
            }
            console.log('Error loading home sections:', error)
        }

        try {
            const newHtml = await this.fetchHtml(buildDaftarUrl(1, [['order', 'latest']]))
            const parsed = parseListPage(newHtml)
            newSection.items = parsed.items
            sectionCallback(newSection)
        } catch (error) {
            if (String((error as Error)?.message ?? error).includes('CLOUDFLARE BYPASS')) {
                throw error
            }
            console.log('Error loading section new_comics:', error)
        }
    }

    override async getSearchTags(): Promise<TagSection[]> {
        const html = await this.fetchHtml(`${BASE_URL}/daftar-komik/`)
        return parseSearchTags(html)
    }

    override async getSearchResults(query: SearchRequest, metadata: any): Promise<PagedResults> {
        const page = Number(metadata?.page ?? 1)
        const title = query.title?.trim() ?? ''
        const genres = getTagValues(query, 'genre:')
        const type = getTagValues(query, 'type:')[0] ?? ''
        const status = getTagValues(query, 'status:')[0] ?? ''
        const order = getTagValues(query, 'order:')[0] ?? ''

        const params: Array<[string, string]> = []
        if (title) params.push(['title', title])
        for (const genre of genres) {
            params.push(['genre[]', genre])
        }
        if (type) params.push(['type', type])
        if (status) params.push(['status', status])
        if (order) params.push(['order', order])

        const html = await this.fetchHtml(buildDaftarUrl(page, params))
        const parsed = parseListPage(html)

        return App.createPagedResults({
            results: parsed.items,
            metadata: parsed.hasNextPage ? { page: page + 1 } : undefined
        })
    }

    override async getViewMoreItems(homepageSectionId: string, metadata: any): Promise<PagedResults> {
        const page = Number(metadata?.page ?? 1)
        let order: string

        switch (homepageSectionId) {
            case 'popular_today':
                order = 'popular'
                break
            case 'latest_update':
                order = 'update'
                break
            case 'new_comics':
                order = 'latest'
                break
            default:
                throw new Error(`View more not supported for section: ${homepageSectionId}`)
        }

        const html = await this.fetchHtml(buildDaftarUrl(page, [['order', order]]))
        const parsed = parseListPage(html)

        return App.createPagedResults({
            results: parsed.items,
            metadata: parsed.hasNextPage ? { page: page + 1 } : undefined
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
