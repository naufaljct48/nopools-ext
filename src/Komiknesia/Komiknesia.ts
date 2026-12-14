import {
    Source,
    Chapter,
    ChapterDetails,
    HomeSection,
    SearchRequest,
    PagedResults,
    HomeSectionType,
    SourceInfo,
    ContentRating,
    BadgeColor,
    SourceIntents,
    TagSection,
    Request,
    Response,
    SourceManga
} from '@paperback/types'
import { BASE_URL, createRequestObject, imageReferer, isImageUrl } from './KomiknesiaHelper'
import {
    hasNextPage,
    parseCardList,
    parseChapterDetails,
    parseChapterList,
    parseHomeSections,
    parseMangaDetails,
    parseSearchTags
} from './KomiknesiaParser'

export const KomiknesiaInfo: SourceInfo = {
    version: '2.0.0',
    name: 'Komiknesia',
    icon: 'icon.png',
    author: 'NaufalJCT48',
    authorWebsite: 'https://github.com/naufaljct48',
    description: 'Extension that pulls manga from komiknesia.cc',
    contentRating: ContentRating.MATURE,
    websiteBaseURL: BASE_URL,
    sourceTags: [
        {
            text: 'Indonesian',
            type: BadgeColor.GREY
        }
    ],
    intents: SourceIntents.MANGA_CHAPTERS | SourceIntents.HOMEPAGE_SECTIONS | SourceIntents.CLOUDFLARE_BYPASS_REQUIRED
}

export class Komiknesia extends Source {
    baseUrl = BASE_URL

    requestManager = App.createRequestManager({
        requestsPerSecond: 4,
        requestTimeout: 15000,
        interceptor: {
            interceptRequest: async (request: Request): Promise<Request> => {
                const url = request.url || ''
                if (isImageUrl(url)) {
                    request.headers = {
                        ...(request.headers ?? {}),
                        'Accept': 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
                        'Referer': imageReferer(url)
                    }
                } else {
                    request.headers = {
                        ...(request.headers ?? {}),
                        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
                        'Referer': `${BASE_URL}/`
                    }
                }
                return request
            },
            interceptResponse: async (response: Response): Promise<Response> => {
                return response
            }
        }
    })

    override async getMangaDetails(mangaId: string): Promise<SourceManga> {
        const request = createRequestObject({
            url: `${BASE_URL}/komik/${mangaId}/`,
            method: 'GET'
        })

        const response = await this.requestManager.schedule(request, 1)
        const $ = this.cheerio.load(response.data as string)
        return parseMangaDetails($, mangaId)
    }

    override async getChapters(mangaId: string): Promise<Chapter[]> {
        const request = createRequestObject({
            url: `${BASE_URL}/komik/${mangaId}/`,
            method: 'GET'
        })

        const response = await this.requestManager.schedule(request, 1)
        const $ = this.cheerio.load(response.data as string)
        return parseChapterList($)
    }

    override async getChapterDetails(mangaId: string, chapterId: string): Promise<ChapterDetails> {
        const request = createRequestObject({
            url: `${BASE_URL}/komik/${mangaId}/${chapterId}/`,
            method: 'GET'
        })

        const response = await this.requestManager.schedule(request, 1)
        const $ = this.cheerio.load(response.data as string)
        return parseChapterDetails($, mangaId, chapterId)
    }

    override async getHomePageSections(sectionCallback: (section: HomeSection) => void): Promise<void> {
        const trendingSection = App.createHomeSection({
            id: 'trending',
            title: 'Komik Trending',
            type: HomeSectionType.singleRowNormal,
            containsMoreItems: true
        })
        const latestSection = App.createHomeSection({
            id: 'latest',
            title: 'Update Terbaru',
            type: HomeSectionType.singleRowNormal,
            containsMoreItems: true
        })
        const ongoingSection = App.createHomeSection({
            id: 'ongoing',
            title: 'Ongoing Terpopuler',
            type: HomeSectionType.singleRowNormal,
            containsMoreItems: true
        })
        const completedSection = App.createHomeSection({
            id: 'completed',
            title: 'Komik Tamat Terpopuler',
            type: HomeSectionType.singleRowNormal,
            containsMoreItems: true
        })

        sectionCallback(trendingSection)
        sectionCallback(latestSection)
        sectionCallback(ongoingSection)
        sectionCallback(completedSection)

        const request = createRequestObject({
            url: `${BASE_URL}/`,
            method: 'GET'
        })

        const response = await this.requestManager.schedule(request, 1)
        const $ = this.cheerio.load(response.data as string)
        const parsed = parseHomeSections($)

        trendingSection.items = parsed.trending
        sectionCallback(trendingSection)

        latestSection.items = parsed.latest
        sectionCallback(latestSection)

        ongoingSection.items = parsed.ongoing
        sectionCallback(ongoingSection)

        completedSection.items = parsed.completed
        sectionCallback(completedSection)
    }

    override async getSearchTags(): Promise<TagSection[]> {
        const request = createRequestObject({
            url: `${BASE_URL}/komik/`,
            method: 'GET'
        })

        const response = await this.requestManager.schedule(request, 1)
        const $ = this.cheerio.load(response.data as string)
        return parseSearchTags($)
    }

    override async getSearchResults(query: SearchRequest, metadata: any): Promise<PagedResults> {
        const page: number = metadata?.page ?? 1
        const params: string[] = []

        const title = query.title?.trim() ?? ''
        if (title) {
            params.push(`q=${encodeURIComponent(title)}`)
        }

        const genres: string[] = []
        let format = ''
        let status = ''
        let sort = ''

        for (const tag of query.includedTags ?? []) {
            const id = tag.id ?? ''
            if (id.startsWith('genre:')) {
                const slug = id.slice(6).trim()
                if (slug) genres.push(slug)
            } else if (id.startsWith('format:')) {
                format = id.slice(7).trim()
            } else if (id.startsWith('status:')) {
                status = id.slice(7).trim()
            } else if (id.startsWith('sort:')) {
                sort = id.slice(5).trim()
            } else if (id.trim()) {
                genres.push(id.trim())
            }
        }

        if (genres.length > 0) {
            params.push(`genre=${genres.map(g => encodeURIComponent(g)).join(',')}`)
        }
        if (format) {
            params.push(`format=${encodeURIComponent(format)}`)
        }
        if (status) {
            params.push(`status=${encodeURIComponent(status)}`)
        }
        if (sort) {
            params.push(`sort=${encodeURIComponent(sort)}`)
        }

        const basePath = page > 1 ? `${BASE_URL}/komik/page/${page}/` : `${BASE_URL}/komik/`
        const url = params.length > 0 ? `${basePath}?${params.join('&')}` : basePath

        const request = createRequestObject({
            url,
            method: 'GET'
        })

        const response = await this.requestManager.schedule(request, 1)
        const $ = this.cheerio.load(response.data as string)
        const results = parseCardList($)
        const hasMore = results.length > 0 && hasNextPage($)

        return App.createPagedResults({
            results,
            metadata: hasMore ? { page: page + 1 } : undefined
        })
    }

    override async getViewMoreItems(homepageSectionId: string, metadata: any): Promise<PagedResults> {
        const page: number = metadata?.page ?? 1
        let sectionPath = ''

        switch (homepageSectionId) {
            case 'latest':
                sectionPath = '/komik'
                break
            case 'trending':
            case 'popular':
                sectionPath = '/komik/populer'
                break
            case 'ongoing':
                sectionPath = '/komik/ongoing'
                break
            case 'completed':
                sectionPath = '/komik/tamat'
                break
            default:
                throw new Error(`View more not supported for section: ${homepageSectionId}`)
        }

        const url = page > 1
            ? `${BASE_URL}${sectionPath}/page/${page}/`
            : `${BASE_URL}${sectionPath}/`

        const request = createRequestObject({
            url,
            method: 'GET'
        })

        const response = await this.requestManager.schedule(request, 1)
        const $ = this.cheerio.load(response.data as string)
        const results = parseCardList($)
        const hasMore = results.length > 0 && hasNextPage($)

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
                'origin': BASE_URL,
                'user-agent': await this.requestManager.getDefaultUserAgent()
            }
        })
    }

    override getMangaShareUrl(mangaId: string): string {
        return `${BASE_URL}/komik/${mangaId}/`
    }
}
