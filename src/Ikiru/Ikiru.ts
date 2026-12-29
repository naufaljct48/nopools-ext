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
import { createRequestObject, PORTAL_URL, WEBSITE_BASE } from './IkiruHelper'
import {
    parseChapterDetails,
    parseChapterList,
    parseMangaDetails,
    parseMangaList,
    parseSearchTags
} from './IkiruParser'

const PAGE_SIZE = 24

const getTagsByPrefix = (tags: Array<{ id: string }> | undefined, prefix: string): string[] => {
    if (!Array.isArray(tags)) return []

    const results: string[] = []
    for (const tag of tags) {
        const value = String(tag?.id ?? '')
        if (value.startsWith(prefix)) results.push(value.replace(prefix, ''))
    }
    return results
}

export const IkiruInfo: SourceInfo = {
    version: '3.0.2',
    name: 'Ikiru',
    icon: 'icon.png',
    author: 'NaufalJCT48',
    authorWebsite: 'https://github.com/naufaljct48',
    description: 'Baca manga, manhwa, dan manhua bahasa Indonesia dari Ikiru.',
    contentRating: ContentRating.MATURE,
    websiteBaseURL: WEBSITE_BASE,
    sourceTags: [{ text: 'Indonesia', type: BadgeColor.GREY }],
    intents: SourceIntents.MANGA_CHAPTERS | SourceIntents.HOMEPAGE_SECTIONS | SourceIntents.CLOUDFLARE_BYPASS_REQUIRED | SourceIntents.SETTINGS_UI
}

export class Ikiru extends Source {
    private activeBase: string = WEBSITE_BASE

    requestManager = App.createRequestManager({
        requestsPerSecond: 4,
        requestTimeout: 15000,
        interceptor: {
            interceptRequest: async (request: Request): Promise<Request> => {
                const isImage = /\.(png|jpe?g|webp|gif|avif)$/i.test((request.url || '').split('?')[0] ?? '')
                const isApi = /\/api\//i.test(request.url || '')
                request.headers = {
                    ...(request.headers ?? {} as Record<string, string>),
                    'Accept': isApi
                        ? 'application/json, text/plain, */*'
                        : isImage
                            ? 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8'
                            : 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
                    'Origin': this.activeBase,
                    'Referer': `${this.activeBase}/`,
                    'Accept-Language': 'en-US,en;q=0.9,id;q=0.8',
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36'
                }
                return request
            },
            interceptResponse: async (response: Response): Promise<Response> => {
                return response
            }
        }
    })

    private async discoverPortalBase(): Promise<string | null> {
        try {
            const req = createRequestObject({ url: PORTAL_URL, headers: { 'Accept': 'text/html,*/*' } }, this.activeBase)
            const res = await this.requestManager.schedule(req, 1)
            const html = String(res.data ?? '')
            const match = html.match(/https?:\/\/(?:[a-z0-9-]+\.)?ikiru\.(?:ws|wtf)/i)
            return match ? match[0].replace(/\/+$/, '') : null
        } catch {
            return null
        }
    }

    private async apiGet(pathAndQuery: string): Promise<any> {
        const tryFetch = async (base: string): Promise<any> => {
            const req = createRequestObject({ url: `${base}${pathAndQuery}` }, base)
            const res = await this.requestManager.schedule(req, 1)
            if (res.status === 403 || res.status === 503) {
                throw new Error(`CLOUDFLARE BYPASS ERROR:\nPlease go to the homepage of <${base}> and press the cloud icon.`)
            }
            const parsed = typeof res.data === 'string' ? JSON.parse(res.data) : res.data
            if (parsed && (parsed.success === false || parsed.error === true)) {
                throw new Error(`Ikiru API error: ${parsed.message ?? 'request failed'}`)
            }
            return parsed
        }

        try {
            return await tryFetch(this.activeBase)
        } catch (err: any) {
            if (String(err?.message ?? '').includes('CLOUDFLARE BYPASS') || String(err?.message ?? '').includes('Ikiru API error')) {
                throw err
            }
            const portalBase = await this.discoverPortalBase()
            if (portalBase && portalBase !== this.activeBase) {
                const res = await tryFetch(portalBase)
                this.activeBase = portalBase
                return res
            }
            throw err
        }
    }

    override async getMangaDetails(mangaId: string): Promise<SourceManga> {
        const json = await this.apiGet(`/api/v1/series/${encodeURIComponent(mangaId)}`)
        return parseMangaDetails(json?.data ?? {}, mangaId, this.activeBase)
    }

    override async getChapters(mangaId: string): Promise<Chapter[]> {
        const json = await this.apiGet(`/api/v1/series/${encodeURIComponent(mangaId)}`)
        const chapters = Array.isArray(json?.data?.chapters) ? json.data.chapters : []
        return parseChapterList(chapters, mangaId)
    }

    override async getChapterDetails(mangaId: string, chapterId: string): Promise<ChapterDetails> {
        const json = await this.apiGet(`/api/v1/series/${encodeURIComponent(mangaId)}/chapters/${encodeURIComponent(chapterId)}`)
        return parseChapterDetails(json?.data ?? {}, mangaId, chapterId, this.activeBase)
    }

    override async getHomePageSections(sectionCallback: (section: HomeSection) => void): Promise<void> {
        const sections: Array<{ path: string, extract: (json: any) => any[], section: HomeSection }> = [
            {
                path: '/api/v1/settings/homepage',
                extract: (j) => Array.isArray(j?.data?.editorChoice) ? j.data.editorChoice : [],
                section: App.createHomeSection({
                    id: 'featured',
                    title: 'Featured',
                    type: HomeSectionType.featured,
                    containsMoreItems: false
                })
            },
            {
                path: `/api/v1/series?page=1&limit=${PAGE_SIZE}&sort=latest`,
                extract: (j) => Array.isArray(j?.data) ? j.data : [],
                section: App.createHomeSection({
                    id: 'latest_update',
                    title: 'Latest Update',
                    type: HomeSectionType.singleRowNormal,
                    containsMoreItems: true
                })
            },
            {
                path: `/api/v1/series?page=1&limit=${PAGE_SIZE}&isProject=true&sort=latest`,
                extract: (j) => Array.isArray(j?.data) ? j.data : [],
                section: App.createHomeSection({
                    id: 'project',
                    title: 'Project',
                    type: HomeSectionType.singleRowNormal,
                    containsMoreItems: true
                })
            },
            {
                path: `/api/v1/series?page=1&limit=${PAGE_SIZE}&sort=added`,
                extract: (j) => Array.isArray(j?.data) ? j.data : [],
                section: App.createHomeSection({
                    id: 'new_titles',
                    title: 'New Series',
                    type: HomeSectionType.singleRowNormal,
                    containsMoreItems: true
                })
            }
        ]

        for (const item of sections) {
            sectionCallback(item.section)
            try {
                const json = await this.apiGet(item.path)
                item.section.items = parseMangaList(item.extract(json), this.activeBase)
                sectionCallback(item.section)
            } catch (error) {
                console.log(`Error loading section ${item.section.id}:`, error)
            }
        }
    }

    override async getSearchTags(): Promise<TagSection[]> {
        const json = await this.apiGet('/api/v1/genres')
        const allGenres = Array.isArray(json?.data) ? json.data : []
        return parseSearchTags(allGenres)
    }

    override async getSearchResults(query: SearchRequest, metadata: any): Promise<PagedResults> {
        const page = Number(metadata?.page ?? 1)
        const searchTerm = query.title?.trim() ?? ''
        const includedTags = (query as any)?.includedTags as Array<{ id: string }> | undefined
        const excludedTags = (query as any)?.excludedTags as Array<{ id: string }> | undefined
        const genres = getTagsByPrefix(includedTags, 'genre:')
        const excludedGenres = getTagsByPrefix(excludedTags, 'genre:')
        const types = getTagsByPrefix(includedTags, 'type:')
        const statuses = getTagsByPrefix(includedTags, 'status:')

        const params: string[] = [`page=${page}`, `limit=${PAGE_SIZE}`, 'sort=popular']
        if (searchTerm) params.push(`q=${encodeURIComponent(searchTerm)}`)
        if (genres.length > 0) params.push(`genre=${encodeURIComponent(genres.join(','))}`)
        if (excludedGenres.length > 0) params.push(`exclude=${encodeURIComponent(excludedGenres.join(','))}`)
        if (types[0]) params.push(`type=${encodeURIComponent(types[0])}`)
        if (statuses[0]) params.push(`status=${encodeURIComponent(statuses[0])}`)

        const json = await this.apiGet(`/api/v1/series?${params.join('&')}`)
        const rawList = Array.isArray(json?.data) ? json.data : []
        const results = parseMangaList(rawList, this.activeBase)
        const hasMore = rawList.length > 0 && (
            typeof json?.pagination?.hasNextPage === 'boolean'
                ? json.pagination.hasNextPage
                : rawList.length >= PAGE_SIZE
        )

        return App.createPagedResults({
            results,
            metadata: hasMore ? { page: page + 1 } : undefined
        })
    }

    override async getViewMoreItems(homepageSectionId: string, metadata: any): Promise<PagedResults> {
        const page = Number(metadata?.page ?? 1)
        let path = ''

        if (homepageSectionId === 'latest_update') {
            path = `/api/v1/series?page=${page}&limit=${PAGE_SIZE}&sort=latest`
        } else if (homepageSectionId === 'project') {
            path = `/api/v1/series?page=${page}&limit=${PAGE_SIZE}&isProject=true&sort=latest`
        } else if (homepageSectionId === 'new_titles') {
            path = `/api/v1/series?page=${page}&limit=${PAGE_SIZE}&sort=added`
        } else {
            throw new Error(`View more not supported for section: ${homepageSectionId}`)
        }

        const json = await this.apiGet(path)
        const rawList = Array.isArray(json?.data) ? json.data : []
        const results = parseMangaList(rawList, this.activeBase)
        const hasMore = rawList.length > 0 && (
            typeof json?.pagination?.hasNextPage === 'boolean'
                ? json.pagination.hasNextPage
                : rawList.length >= PAGE_SIZE
        )

        return App.createPagedResults({
            results,
            metadata: hasMore ? { page: page + 1 } : undefined
        })
    }

    override async getCloudflareBypassRequestAsync(): Promise<Request> {
        return App.createRequest({
            url: `${this.activeBase}/`,
            method: 'GET',
            headers: {
                'referer': `${this.activeBase}/`,
                'origin': `${this.activeBase}/`,
                'user-agent': await this.requestManager.getDefaultUserAgent()
            }
        })
    }

    override getMangaShareUrl(mangaId: string): string {
        return `${this.activeBase}/series/${encodeURIComponent(mangaId)}`
    }
}
