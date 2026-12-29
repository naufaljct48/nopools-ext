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
import { WEBSITE_BASE, createRequestObject, extractMangaId } from './KiryuuHelper'
import {
    parseMangaDetails,
    parseChapterList,
    parseChapterDetails,
    parseMangaList,
    parseSearchTags
} from './KiryuuParser'

const isTransientServerError = (response: Response): boolean => {
    if (response.status >= 500) return true
    const body = String(response.data ?? '')
    return body.includes('Error establishing a database connection') || body.includes('<title>Database Error</title>')
}

const scheduleWithRetry = async (requestManager: any, request: Request, maxAttempts = 5): Promise<Response> => {
    let lastResponse: Response | undefined
    let lastError: unknown

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
            const response = await requestManager.schedule(request, 1) as Response
            if (!isTransientServerError(response)) return response
            lastResponse = response
            lastError = undefined
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error)
            if (!/status code 5\d\d/i.test(message) || attempt === maxAttempts) throw error
            lastError = error
        }
    }

    if (lastResponse) return lastResponse
    throw lastError ?? new Error(`Request failed after ${maxAttempts} attempts: ${request.url}`)
}

const getSearchNonce = async (requestManager: any): Promise<string> => {
    const request = createRequestObject({
        url: `${WEBSITE_BASE}/wp-admin/admin-ajax.php?type=search_form&action=get_nonce`,
        headers: {
            'hx-request': 'true',
            'referer': `${WEBSITE_BASE}/advanced-search/`
        }
    })
    const response = await scheduleWithRetry(requestManager, request)
    const nonce = String(response.data ?? '').match(/name=['"]search_nonce['"]\s+value=['"]([^'"]+)['"]/)?.[1] ?? ''
    if (!nonce) throw new Error('Failed to get Kiryuu search nonce')
    return nonce
}

const createAdvancedSearchBody = (nonce: string, page: number, query: string, genres: string[], types: string[], statuses: string[], orderBy: string): string => {
    return [
        `search_nonce=${encodeURIComponent(nonce)}`,
        'inclusion=OR',
        'exclusion=OR',
        `page=${page}`,
        `genre=${encodeURIComponent(JSON.stringify(genres))}`,
        `genre_exclude=${encodeURIComponent(JSON.stringify([]))}`,
        `author=${encodeURIComponent(JSON.stringify([]))}`,
        `artist=${encodeURIComponent(JSON.stringify([]))}`,
        'project=0',
        `type=${encodeURIComponent(JSON.stringify(types))}`,
        `status=${encodeURIComponent(JSON.stringify(statuses))}`,
        'order=desc',
        `orderby=${encodeURIComponent(orderBy)}`,
        `query=${encodeURIComponent(query)}`
    ].join('&')
}

const getIncludedTagsByPrefix = (query: SearchRequest, prefix: string): string[] => {
    const tags = (query as any)?.includedTags as Array<{ id: string }> | undefined
    if (!Array.isArray(tags)) return []

    const results: string[] = []
    for (const tag of tags) {
        const value = String(tag?.id ?? '')
        if (value.startsWith(prefix)) results.push(value.replace(prefix, ''))
    }
    return results
}

export const KiryuuInfo: SourceInfo = {
    version: '2.2.14',
    name: 'Kiryuu',
    icon: 'icon.png',
    author: 'NaufalJCT48',
    authorWebsite: 'https://github.com/naufaljct48',
    description: 'Baca manga, manhwa, dan manhua bahasa Indonesia dari Kiryuu.',
    contentRating: ContentRating.MATURE,
    websiteBaseURL: WEBSITE_BASE,
    sourceTags: [{ text: 'Indonesia', type: BadgeColor.GREY }],
    intents: SourceIntents.MANGA_CHAPTERS | SourceIntents.HOMEPAGE_SECTIONS | SourceIntents.CLOUDFLARE_BYPASS_REQUIRED | SourceIntents.SETTINGS_UI,
}

export class Kiryuu extends Source {
    requestManager = App.createRequestManager({
        requestsPerSecond: 4,
        requestTimeout: 15000,
        interceptor: {
            interceptRequest: async (request: Request): Promise<Request> => {
                const isImage = /\.(png|jpe?g|webp|gif)$/i.test(request.url)
                if (isImage) {
                    request.headers = {
                        ...(request.headers ?? {} as Record<string, string>),
                        'Accept': 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
                        'Referer': `${WEBSITE_BASE}/`
                    }
                } else {
                    request.headers = {
                        ...(request.headers ?? {} as Record<string, string>),
                        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
                        'Origin': WEBSITE_BASE,
                        'Referer': `${WEBSITE_BASE}/`,
                        'Accept-Language': 'en-US,en;q=0.9,id;q=0.8',
                        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36'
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
            url: `${WEBSITE_BASE}/manga/${mangaId}/`
        })
        const response = await scheduleWithRetry(this.requestManager, request)
        return parseMangaDetails(response.data as string, mangaId)
    }

    override async getChapters(mangaId: string): Promise<Chapter[]> {
        const detailsRequest = createRequestObject({
            url: `${WEBSITE_BASE}/manga/${mangaId}/`
        })
        const detailsResponse = await scheduleWithRetry(this.requestManager, detailsRequest)
        const detailsHtml = String(detailsResponse.data ?? '')
        const numericMangaId = extractMangaId(detailsHtml)

        if (numericMangaId) {
            const request = createRequestObject({
                url: `${WEBSITE_BASE}/wp-admin/admin-ajax.php?manga_id=${numericMangaId}&page=1&action=chapter_list`,
                headers: {
                    'hx-request': 'true',
                    'referer': `${WEBSITE_BASE}/manga/${mangaId}/`
                }
            })
            try {
                const response = await scheduleWithRetry(this.requestManager, request)
                const ajaxChapters = parseChapterList(String(response.data ?? ''), mangaId)
                if (ajaxChapters.length > 0) return ajaxChapters
            } catch {
                // Fall back to chapters embedded on the manga detail page
            }
        }

        const inlineChapters = parseChapterList(detailsHtml, mangaId)
        if (inlineChapters.length > 0) return inlineChapters

        if (!numericMangaId) throw new Error(`Failed to extract manga_id from ${mangaId}`)
        return []
    }

    override async getChapterDetails(mangaId: string, chapterId: string): Promise<ChapterDetails> {
        const request = createRequestObject({
            url: `${WEBSITE_BASE}/manga/${mangaId}/${chapterId}/`
        })
        const response = await scheduleWithRetry(this.requestManager, request)
        return parseChapterDetails(response.data as string, mangaId, chapterId)
    }

    override async getHomePageSections(sectionCallback: (section: HomeSection) => void): Promise<void> {
        const featuredSection = App.createHomeSection({
            id: 'featured',
            title: 'Featured',
            type: HomeSectionType.featured,
            containsMoreItems: false
        })
        const projectSection = App.createHomeSection({
            id: 'project_updates',
            title: 'Project Updates',
            type: HomeSectionType.singleRowNormal,
            containsMoreItems: true
        })
        const latestSection = App.createHomeSection({
            id: 'latest_update',
            title: 'Latest Update',
            type: HomeSectionType.singleRowNormal,
            containsMoreItems: true
        })

        sectionCallback(featuredSection)
        sectionCallback(projectSection)
        sectionCallback(latestSection)

        const latestResponse = await scheduleWithRetry(
            this.requestManager,
            createRequestObject({ url: `${WEBSITE_BASE}/latest/` })
        )
        const latestItems = parseMangaList(latestResponse.data as string)
        featuredSection.items = latestItems.slice(0, 12)
        sectionCallback(featuredSection)

        const projectResponse = await scheduleWithRetry(
            this.requestManager,
            createRequestObject({ url: `${WEBSITE_BASE}/project/` })
        )
        projectSection.items = parseMangaList(projectResponse.data as string)
        sectionCallback(projectSection)

        latestSection.items = latestItems
        sectionCallback(latestSection)
    }

    override async getSearchTags(): Promise<TagSection[]> {
        const request = createRequestObject({
            url: `${WEBSITE_BASE}/advanced-search/`
        })
        const response = await scheduleWithRetry(this.requestManager, request)
        return parseSearchTags(response.data as string)
    }

    override async getSearchResults(query: SearchRequest, metadata: any): Promise<PagedResults> {
        const page = metadata?.page ?? 1
        const searchTerm = query.title?.trim() ?? ''
        const genreList = getIncludedTagsByPrefix(query, 'genre:')
        const typeList = getIncludedTagsByPrefix(query, 'type:')
        const statusList = getIncludedTagsByPrefix(query, 'status:')

        const nonce = await getSearchNonce(this.requestManager)
        const request = createRequestObject({
            url: `${WEBSITE_BASE}/wp-admin/admin-ajax.php?action=advanced_search`,
            method: 'POST',
            data: createAdvancedSearchBody(nonce, page, searchTerm, genreList, typeList, statusList, 'updated'),
            headers: {
                'content-type': 'application/x-www-form-urlencoded',
                'origin': WEBSITE_BASE,
                'referer': `${WEBSITE_BASE}/advanced-search/`,
                'x-requested-with': 'XMLHttpRequest'
            }
        })

        const response = await scheduleWithRetry(this.requestManager, request)
        const results = parseMangaList(response.data as string)
        const hasMore = results.length >= 20

        return App.createPagedResults({
            results,
            metadata: hasMore ? { page: page + 1 } : undefined
        })
    }

    override async getViewMoreItems(homepageSectionId: string, metadata: any): Promise<PagedResults> {
        const page = metadata?.page ?? 1

        let url: string
        if (homepageSectionId === 'latest_update') {
            url = `${WEBSITE_BASE}/latest/?the_page=${page}`
        } else if (homepageSectionId === 'project_updates') {
            url = `${WEBSITE_BASE}/project/?the_page=${page}`
        } else {
            throw new Error(`View more not supported for section: ${homepageSectionId}`)
        }

        const request = createRequestObject({ url })
        const response = await scheduleWithRetry(this.requestManager, request)
        const html = String(response.data ?? '')
        const results = parseMangaList(html)
        const hasMore = results.length > 0 && html.includes(`the_page=${page + 1}`)

        return App.createPagedResults({
            results,
            metadata: hasMore ? { page: page + 1 } : undefined
        })
    }

    override async getCloudflareBypassRequestAsync(): Promise<Request> {
        return App.createRequest({
            url: `${WEBSITE_BASE}/`,
            method: 'GET',
            headers: {
                'referer': `${WEBSITE_BASE}/`,
                'origin': `${WEBSITE_BASE}/`,
                'user-agent': await this.requestManager.getDefaultUserAgent()
            }
        })
    }

    override getMangaShareUrl(mangaId: string): string {
        return `${WEBSITE_BASE}/manga/${mangaId}`
    }
}
