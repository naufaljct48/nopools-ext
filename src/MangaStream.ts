
import {
    Chapter,
    ChapterDetails,
    ChapterProviding,
    DUINavigationButton,
    DUISection,
    HomePageSectionsProviding,
    HomeSection,
    HomeSectionType,
    MangaProviding,
    PagedResults,
    PartialSourceManga,
    Request,
    Response,
    SearchRequest,
    SearchResultsProviding,
    Source,
    SourceManga,
    SourceStateManager,
    TagSection
} from '@paperback/types'

import * as cheerio from 'cheerio'
import { AnyNode } from 'domhandler'

import { MangaStreamParser } from './MangaStreamParser'
import { URLBuilder } from './UrlBuilder'
import {
    createHomeSection,
    DefaultHomeSectionData,
    getFilterTagsBySection,
    getIncludedTagBySection,
    HomeSectionData
} from './MangaStreamHelper'

import {
    Months,
    StatusTypes
} from './MangaStreamInterfaces'

// Set the version for the base, changing this version will change the versions of all sources
const BASE_VERSION = '3.1.4'
export const getExportVersion = (EXTENSION_VERSION: string): string => {
    return BASE_VERSION.split('.').map((x, index) => Number(x) + Number(EXTENSION_VERSION.split('.')[index])).join('.')
}

export abstract class MangaStream extends Source {
    // @ts-ignore - Paperback runtime injects cheerio via arguments
    constructor(...args: any[]) {
        super(...args)
        this.configureSections()
    }

    // ----REQUEST MANAGER----
    requestManager = App.createRequestManager({
        requestsPerSecond: 5,
        requestTimeout: 15000,
        interceptor: {
            interceptRequest: async (request: Request): Promise<Request> => {
                request.headers = {
                    ...(request.headers ?? {}), ...{
                        'user-agent': await this.requestManager.getDefaultUserAgent(),
                        referer: `${this.baseUrl}/`, ...((request.url.includes('wordpress.com') || request.url.includes('wp.com')) && {
                            Accept: 'image/avif,image/webp,*/*'
                        }) // Used for images hosted on Wordpress blogs
                    }
                }

                request.url = request.url.replace(/^http:/, 'https:')

                return request
            },

            interceptResponse: async (response: Response): Promise<Response> => {
                if (response.headers.location) {
                    response.headers.location = response.headers.location.replace(/^http:/, 'https:')
                }
                return response
            }
        }
    })

    async getSourceMenu(): Promise<DUISection> {
        return App.createDUISection({
            id: 'sourceMenu',
            header: 'Source Menu',
            isHidden: false,
            rows: async () => [
                this.sourceSettings(this.stateManager)
            ]
        })
    }

    sourceSettings = (stateManager: SourceStateManager): DUINavigationButton => {
        return App.createDUINavigationButton({
            id: 'mangastream_settings',
            label: 'Source Settings',
            form: App.createDUIForm({
                sections: async () => [
                    App.createDUISection({
                        id: 'use_postids',
                        isHidden: false,
                        footer: 'Enabling will make the source slower, but more reliable!\nCHANGING THIS OPTION WILL ERASE YOUR READING PROGRESS FOR THIS SOURCE!',
                        rows: async () => [
                            App.createDUISwitch({
                                id: 'postId',
                                label: 'Use post IDs',
                                value: App.createDUIBinding({
                                    get: async () => await stateManager.retrieve('postId') ?? this.usePostIds,
                                    set: async (newValue) => await stateManager.store('postId', this.usePostIds ? newValue : false)
                                })
                            })
                        ]
                    })
                ]
            })
        })
    }

    async getUsePostIds(): Promise<boolean> {
        const userPreference = await this.stateManager.retrieve('postId') ?? true

        if (userPreference && this.usePostIds) {
            return true
        } else {
            return false
        }
    }

    /**
     * The URL of the website. Eg. https://mangadark.com without a trailing slash
     */
    abstract baseUrl: string

    /**
     * The language code which this source supports.
     */
    language = '🇮🇩'

    // ----GENERAL SELECTORS----

    /**
     * The pathname between the domain and the manga.
     * Eg. https://mangadark.com/manga/mashle-magic-and-muscles the pathname would be "manga"
     * Default = "manga"
     */
    directoryPath = 'manga'

    /**
     * Some websites have the Cloudflare defense check enabled on specific parts of the website, these need to be loaded when using the Cloudflare bypass within the app
     */
    bypassPage = ''

    /**
     * If it's not possible to use postIds for certain reasons, you can disable this here.
     */
    usePostIds = true

    /**
     * Set to true on a source that moved from post IDs to slugs only recently: lists then keep
     * returning the post ID of a title this device already knew, so saved titles still match.
     * Leave it off where the move is older, because those libraries already hold slugs.
     */
    keepKnownPostIds = false

    /**
     * The query parameter name used for title search.
     * Default = "s"
     */
    searchTitleParam = 's'

    /**
     * Use `/<directoryPath>/page/<N>/?<searchTitleParam>=...` for title search page 2+.
     */
    searchPagePath = true

    // ----MANGA DETAILS SELECTORS----
    /**
     * The selector for alternative titles.
     * This can change depending on the language
     * Leave default if not used!
     * Default = "b:contains(Alternative Titles)"
     */
    manga_selector_AlternativeTitles = 'Alternative Titles'
    /**
     * The selector for authors.
     * This can change depending on the language
     * Leave default if not used!
     * Default = "Author" (English)
     */
    manga_selector_author = 'Author'
    /**
     * The selector for artists.
     * This can change depending on the language
     * Leave default if not used!
     * Default = "Artist" (English)
     */
    manga_selector_artist = 'Artist'
    /**
     * The selector for status.
     * This can change depending on the language
     * Leave default if not used!
     * Default = "Status" (English)
     * THESE ARE CASE SENSITIVE!
    */
    manga_selector_status = 'Status'

    //----MANGA TAG SELECTORS----
    manga_tag_selector_box = 'span.mgen'

    // ----STATUS SELECTORS----
    /**
     * The selector for the manga status.
     * These can change depending on the language
     * Default = ONGOING: "ONGOING", COMPLETED: "COMPLETED"
     */
    manga_StatusTypes: StatusTypes = {
        ONGOING: 'ONGOING',
        COMPLETED: 'COMPLETED'
    }

    // ----DATE SELECTORS----
    /**
     * Enter the months for the website's language in correct order, case insensitive.
     * Default = English Translation
     */
    dateMonths: Months = {
        january: 'January',
        february: 'February',
        march: 'March',
        april: 'April',
        may: 'May',
        june: 'June',
        july: 'July',
        august: 'August',
        september: 'September',
        october: 'October',
        november: 'November',
        december: 'December'
    }

    // ----HOMESCREEN SELECTORS----
    /**
     * Enable or disable the "Popular Today" section on the homescreen
     * Some sites don't have this section on this homescreen, if they don't disable this.
     * Enabled Default = true
     * Selector Default = "h2:contains(Popular Today)"
     */

    configureSections(): void { return }

    homescreen_sections: Record<'popular_today' | 'latest_update' | 'new_titles' | 'project' | 'top_alltime' | 'top_monthly' | 'top_weekly', HomeSectionData> = {
        'popular_today': {
            ...DefaultHomeSectionData,
            section: createHomeSection('popular_today', 'Popular Today', false, HomeSectionType.featured),
            selectorFunc: ($: cheerio.CheerioAPI) => $('div.bsx', $('h2:contains(Popular Today)')?.parent()?.next()),
            titleSelectorFunc: ($: cheerio.CheerioAPI, element: cheerio.BasicAcceptedElems<AnyNode>) => $('a', element).attr('title'),
            subtitleSelectorFunc: ($: cheerio.CheerioAPI, element: cheerio.BasicAcceptedElems<AnyNode>) => $('div.epxs', element).first().text().trim(),
            getViewMoreItemsFunc: (page: string) => `${this.directoryPath}/?page=${page}&order=popular`,
            sortIndex: 10
        },
        'latest_update': {
            ...DefaultHomeSectionData,
            section: createHomeSection('latest_update', 'Latest Updates'),
            selectorFunc: ($: cheerio.CheerioAPI) => $('div.uta', $('h2:contains(Latest Update)')?.parent()?.next()),
            titleSelectorFunc: ($: cheerio.CheerioAPI, element: cheerio.BasicAcceptedElems<AnyNode>) => $('a', element).attr('title'),
            subtitleSelectorFunc: ($: cheerio.CheerioAPI, element: cheerio.BasicAcceptedElems<AnyNode>) => $('li > a, div.epxs', $('span.eggchap, div.luf, div.bigor', element)).first().text().trim(),
            getViewMoreItemsFunc: (page: string) => `${this.directoryPath}/?page=${page}&order=update`,
            sortIndex: 20
        },
        'new_titles': {
            ...DefaultHomeSectionData,
            section: createHomeSection('new_titles', 'New Titles'),
            selectorFunc: ($: cheerio.CheerioAPI) => $('li', $('h3:contains(New Series)')?.parent()?.next()),
            subtitleSelectorFunc: ($: cheerio.CheerioAPI, element: cheerio.BasicAcceptedElems<AnyNode>) => $('span a', element).toArray().map(x => $(x).text().trim()).join(', '),
            getViewMoreItemsFunc: (page: string) => `${this.directoryPath}/?page=${page}&order=latest`,
            sortIndex: 30
        },
        'project': {
            ...DefaultHomeSectionData,
            section: createHomeSection('project', 'Project Update'),
            selectorFunc: ($: cheerio.CheerioAPI) => $('div.bsx', $('h2:contains(Project Update)')?.parent()?.next()),
            titleSelectorFunc: ($: cheerio.CheerioAPI, element: cheerio.BasicAcceptedElems<AnyNode>) => $('a', element).attr('title'),
            subtitleSelectorFunc: ($: cheerio.CheerioAPI, element: cheerio.BasicAcceptedElems<AnyNode>) => $('div.epxs', element).first().text().trim(),
            getViewMoreItemsFunc: (page: string) => `project/page/${page}/`,
            sortIndex: 35,
            enabled: false
        },
        'top_alltime': {
            ...DefaultHomeSectionData,
            section: createHomeSection('top_alltime', 'Top All Time', false),
            selectorFunc: ($: cheerio.CheerioAPI) => $('li', $('div.serieslist.pop.wpop.wpop-alltime')),
            subtitleSelectorFunc: ($: cheerio.CheerioAPI, element: cheerio.BasicAcceptedElems<AnyNode>) => $('span a', element).toArray().map(x => $(x).text().trim()).join(', '),
            sortIndex: 40
        },
        'top_monthly': {
            ...DefaultHomeSectionData,
            section: createHomeSection('top_monthly', 'Top Monthly', false),
            selectorFunc: ($: cheerio.CheerioAPI) => $('li', $('div.serieslist.pop.wpop.wpop-monthly')),
            subtitleSelectorFunc: ($: cheerio.CheerioAPI, element: cheerio.BasicAcceptedElems<AnyNode>) => $('span a', element).toArray().map(x => $(x).text().trim()).join(', '),
            sortIndex: 50
        },
        'top_weekly': {
            ...DefaultHomeSectionData,
            section: createHomeSection('top_weekly', 'Top Weekly', false),
            selectorFunc: ($: cheerio.CheerioAPI) => $('li', $('div.serieslist.pop.wpop.wpop-weekly')),
            subtitleSelectorFunc: ($: cheerio.CheerioAPI, element: cheerio.BasicAcceptedElems<AnyNode>) => $('span a', element).toArray().map(x => $(x).text().trim()).join(', '),
            sortIndex: 60
        }
    }

    stateManager = App.createSourceStateManager()
    parser = new MangaStreamParser()
    chapterLinks: Map<string, Record<string, string>> = new Map()

    rememberChapterLinks(mangaId: string, $: cheerio.CheerioAPI): void {
        const links: Record<string, string> = Object.create(null)
        const seen = new Set<string>()
        let count = 0

        for (const chapter of $('div#chapterlist li[data-num]').toArray()) {
            const id = $(chapter).attr('data-num')
            if (!id || seen.has(id)) continue
            seen.add(id)
            const href = $('a', chapter).attr('href') ?? ''
            if (href) {
                links[id] = href
                count++
            }
        }

        if (count === 0) return

        this.chapterLinks.delete(mangaId)
        this.chapterLinks.set(mangaId, links)
        while (this.chapterLinks.size > 10) {
            const oldest = this.chapterLinks.keys().next().value
            if (oldest === undefined) break
            this.chapterLinks.delete(oldest)
        }
    }

    getMangaShareUrl(mangaId: string): string {
        // A numeric id on a slug-mode source is a legacy postId (see getMangaPageUrl)
        return this.usePostIds || /^\d+$/.test(mangaId) ? `${this.baseUrl}/?p=${mangaId}/` : `${this.baseUrl}/${this.directoryPath}/${mangaId}/`
    }

    /**
     * URL of a manga's detail page. On a source that switched to slugs (`usePostIds = false`) a purely
     * numeric id is a legacy postId saved in the user's library from when the source still used post
     * IDs: resolve it through the postId -> slug map that slugToPostId() stored, and only fall back to
     * /?p= when the map has no entry. The map shares one namespace with slug -> postId entries, so a
     * numeric value read back is a postId, not a slug, and is ignored.
     */
    async getMangaPageUrl(mangaId: string): Promise<string> {
        if (await this.getUsePostIds()) {
            return `${this.baseUrl}/?p=${mangaId}/`
        }

        if (!this.usePostIds && /^\d+$/.test(mangaId)) {
            const slug = await this.stateManager.retrieve(mangaId)
            if (typeof slug === 'string' && slug && !/^\d+$/.test(slug)) {
                return `${this.baseUrl}/${this.directoryPath}/${slug}/`
            }
            return `${this.baseUrl}/?p=${mangaId}/`
        }

        return `${this.baseUrl}/${this.directoryPath}/${mangaId}/`
    }

    async getMangaDetails(mangaId: string): Promise<SourceManga> {
        const request = App.createRequest({
            url: await this.getMangaPageUrl(mangaId),
            method: 'GET'
        })

        const response = await this.requestManager.schedule(request, 1)
        this.checkResponseError(response)
        const $ = cheerio.load(response.data as string)

        return this.parser.parseMangaDetails($, mangaId, this)
    }

    async getChapters(mangaId: string): Promise<Chapter[]> {
        const request = App.createRequest({
            url: await this.getMangaPageUrl(mangaId),
            method: 'GET'
        })

        const response = await this.requestManager.schedule(request, 1)
        this.checkResponseError(response)
        const $ = cheerio.load(response.data as string)

        const chapters = this.parser.parseChapterList($, mangaId, this)
        this.rememberChapterLinks(mangaId, $)
        return chapters
    }

    async getChapterDetails(mangaId: string, chapterId: string): Promise<ChapterDetails> {
        const cachedLinks = this.chapterLinks.get(mangaId)
        const cachedUrl = cachedLinks?.[chapterId]
        if (cachedLinks && cachedUrl) {
            const cachedRequest = App.createRequest({
                url: cachedUrl,
                method: 'GET'
            })
            const cachedResponse = await this.requestManager.schedule(cachedRequest, 1)
            if (cachedResponse.status !== 404) {
                this.checkResponseError(cachedResponse)
                const cached$ = cheerio.load(cachedResponse.data as string)
                return this.parser.parseChapterDetails(cached$, mangaId, chapterId)
            }
            delete cachedLinks[chapterId]
            if (Object.keys(cachedLinks).length === 0) {
                this.chapterLinks.delete(mangaId)
            }
        }

        // Request the manga page
        const request = App.createRequest({
            url: await this.getMangaPageUrl(mangaId),
            method: 'GET'
        })

        const response = await this.requestManager.schedule(request, 1)
        this.checkResponseError(response)
        const $ = cheerio.load(response.data as string)

        //const chapter = $('div#chapterlist').find('li[data-num="' + chapterId + '"]')
        const chapters = $('div#chapterlist').find('li').toArray()
        if (chapters.length === 0) {
            throw new Error(`Unable to fetch chapter list for manga with mangaId: ${mangaId}`)
        }

        this.rememberChapterLinks(mangaId, $)

        const chapter = chapters.find(x => $(x).attr('data-num') === chapterId)
        if (!chapter) {
            throw new Error(`Unable to fetch a chapter for chapter number: ${chapterId}`)
        }

        // Fetch the ID (URL) of the chapter
        const id = $('a', chapter).attr('href') ?? ''
        if (!id) {
            throw new Error(`Unable to fetch id for chapter with chapter id: ${chapterId}`)
        }
        // Request the chapter page
        const _request = App.createRequest({
            url: id,
            method: 'GET'
        })

        const _response = await this.requestManager.schedule(_request, 1)
        this.checkResponseError(_response)
        const _$ = cheerio.load(_response.data as string)

        return this.parser.parseChapterDetails(_$, mangaId, chapterId)
    }

    async getSearchTags(): Promise<TagSection[]> {
        const request = App.createRequest({
            url: `${this.baseUrl}/${this.directoryPath}/`,
            method: 'GET'
        })

        const response = await this.requestManager.schedule(request, 1)
        this.checkResponseError(response)
        const $ = cheerio.load(response.data as string)

        return this.parser.parseTags($)
    }

    async getSearchResults(query: SearchRequest, metadata: any): Promise<PagedResults> {
        const page: number = metadata?.page ?? 1

        const request = await this.constructSearchRequest(page, query)
        const response = await this.requestManager.schedule(request, 1)
        this.checkResponseError(response)
        const $ = cheerio.load(response.data as string)
        const results = await this.parser.parseSearchResults($, this)

        const usePostIds = await this.getUsePostIds()
        const manga: PartialSourceManga[] = []
        for (const result of results) {
            const mangaId: string = usePostIds
                ? await this.slugToPostId(result.slug, result.path)
                : await this.resolveListId(result.slug)

            manga.push(App.createPartialSourceManga({
                mangaId,
                image: result.image,
                title: result.title,
                subtitle: result.subtitle
            }))
        }

        metadata = !this.parser.isLastPage($, 'view_more') ? { page: page + 1 } : undefined
        return App.createPagedResults({
            results: manga,
            metadata
        })
    }

    async constructSearchRequest(page: number, query: SearchRequest): Promise<any> {
        const rawGenreSlug = !query?.title
            ? query?.includedTags?.find(tag => tag.id && !tag.id.includes(':'))?.id
            : undefined
        if (rawGenreSlug) {
            const path = page > 1
                ? `genres/${rawGenreSlug}/page/${page}/`
                : `genres/${rawGenreSlug}/`
            return App.createRequest({
                url: `${this.baseUrl}/${path}`,
                method: 'GET'
            })
        }

        let urlBuilder: URLBuilder = new URLBuilder(this.baseUrl)
            .addPathComponent(this.directoryPath)

        if (query?.title) {
            if (this.searchPagePath && page > 1) {
                urlBuilder = urlBuilder
                    .addPathComponent('page')
                    .addPathComponent(page.toString())
            } else {
                urlBuilder = urlBuilder.addQueryParameter('page', page.toString())
            }
            urlBuilder = urlBuilder.addQueryParameter(this.searchTitleParam, encodeURIComponent(query?.title.replace(/[\u2019\u2013][a-z]*/g, '') ?? ''))
        } else {
            urlBuilder = urlBuilder
                .addQueryParameter('page', page.toString())
                .addQueryParameter('genre', getFilterTagsBySection('genres', query?.includedTags, true))
                .addQueryParameter('genre', getFilterTagsBySection('genres', query?.excludedTags, false, await this.supportsTagExclusion()))
                .addQueryParameter('status', getIncludedTagBySection('status', query?.includedTags))
                .addQueryParameter('type', getIncludedTagBySection('type', query?.includedTags))
                .addQueryParameter('order', getIncludedTagBySection('order', query?.includedTags))
        }

        return App.createRequest({
            url: urlBuilder.buildUrl({ addTrailingSlash: true, includeUndefinedParameters: false }),
            method: 'GET'
        })
    }

    async supportsTagExclusion(): Promise<boolean> {
        return false
    }

    async getHomePageSections(sectionCallback: (section: HomeSection) => void): Promise<void> {
        const request = App.createRequest({
            url: `${this.baseUrl}/`,
            method: 'GET'
        })

        const response = await this.requestManager.schedule(request, 1)
        this.checkResponseError(response)
        const $ = cheerio.load(response.data as string)

        const promises: Promise<void>[] = []
        const sectionValues = Object.values(this.homescreen_sections).sort((n1, n2) => n1.sortIndex - n2.sortIndex)
        for (const section of sectionValues) {
            if (!section.enabled) {
                continue
            }
            // Let the app load empty sections
            sectionCallback(section.section)
        }

        for (const section of sectionValues) {
            if (!section.enabled) {
                continue
            }

            // IIFE async: `new Promise(async () => ...)` never calls resolve, hanging Promise.all
            promises.push((async () => {
                section.section.items = await this.parser.parseHomeSection($, section, this)
                sectionCallback(section.section)
            })())
        }

        // Make sure the function completes
        await Promise.all(promises)
    }

    async getHomePageSection(sectionCallback: (section: HomeSection) => void): Promise<void> {
        return this.getHomePageSections(sectionCallback)
    }

    async getViewMoreItems(homepageSectionId: string, metadata: any): Promise<PagedResults> {
        const page: number = metadata?.page ?? 1

        // eslint-disable-next-line @typescript-eslint/ban-ts-comment
        // @ts-ignore
        const param = this.homescreen_sections[homepageSectionId].getViewMoreItemsFunc(page) ?? undefined
        if (!param) {
            throw new Error(`Invalid homeSectionId | ${homepageSectionId}`)
        }

        const request = App.createRequest({
            url: `${this.baseUrl}/${param}`,
            method: 'GET'
        })

        const response = await this.requestManager.schedule(request, 1)
        this.checkResponseError(response)
        const $ = cheerio.load(response.data as string)

        const items: PartialSourceManga[] = await this.parser.parseViewMore($, this)
        metadata = !this.parser.isLastPage($, 'view_more') ? { page: page + 1 } : undefined
        return App.createPagedResults({
            results: items,
            metadata
        })
    }

    // Utility

    async resolveListId(slug: string): Promise<string> {
        if (!slug || !this.keepKnownPostIds) return slug
        const mapped = await this.stateManager.retrieve(slug)
        if ((typeof mapped === 'string' || typeof mapped === 'number') && /^\d+$/.test(String(mapped))) {
            return String(mapped)
        }
        return slug
    }

    async slugToPostId(slug: string, path: string): Promise<string> {
        if ((await this.stateManager.retrieve(slug)) == null) {
            const postId = await this.convertSlugToPostId(slug, path)

            const existingMappedSlug = await this.stateManager.retrieve(postId)
            if (existingMappedSlug != null) {
                await this.stateManager.store(slug, undefined)
            }

            await this.stateManager.store(postId, slug)
            await this.stateManager.store(slug, postId)
        }

        const postId = await this.stateManager.retrieve(slug)
        if (!postId) {
            throw new Error(`Unable to fetch postId for slug:${slug}`)
        }

        return postId
    }

    async convertPostIdToSlug(postId: number): Promise<any> {
        const request = App.createRequest({
            url: `${this.baseUrl}/?p=${postId}`,
            method: 'GET'
        })

        const response = await this.requestManager.schedule(request, 1)
        this.checkResponseError(response)
        const $ = cheerio.load(response.data as string)

        let parseSlug: any
        // Step 1: Try to get slug from og-url
        parseSlug = String($('meta[property="og:url"]').attr('content'))

        // Step 2: Try to get slug from canonical
        if (!parseSlug.includes(this.baseUrl)) {
            parseSlug = String($('link[rel="canonical"]').attr('href'))
        }

        if (!parseSlug || !parseSlug.includes(this.baseUrl)) {
            throw new Error('Unable to parse slug!')
        }

        parseSlug = parseSlug.replace(/\/$/, '').split('/')

        const slug = parseSlug.slice(-1).pop()
        const path = parseSlug.slice(-2).shift()

        return {
            path,
            slug
        }
    }

    async convertSlugToPostId(slug: string, path: string): Promise<string> {
        // Credit to the MadaraDex team :-D
        const headRequest = App.createRequest({
            url: `${this.baseUrl}/${path}/${slug}/`,
            method: 'HEAD'
        })
        const headResponse = await this.requestManager.schedule(headRequest, 1)
        this.checkResponseError(headResponse)

        let postId: any

        const postIdRegex = headResponse?.headers.Link?.match(/\?p=(\d+)/)
        if (postIdRegex?.[1]) {
            postId = postIdRegex[1]
        }

        if (postId || !isNaN(Number(postId))) {
            return postId?.toString()
        }

        const request = App.createRequest({
            url: `${this.baseUrl}/${path}/${slug}/`,
            method: 'GET'
        })

        const response = await this.requestManager.schedule(request, 1)
        this.checkResponseError(response)
        const $ = cheerio.load(response.data as string)

        // Step 1: Try to get postId from shortlink
        postId = Number($('link[rel="shortlink"]')?.attr('href')?.split('/?p=')[1])

        // Step 2: If no number has been found, try to parse from data-id
        if (isNaN(postId)) {
            postId = Number($('div.bookmark').attr('data-id'))
        }

        // Step 3: If no number has been found, try to parse from manga script
        if (isNaN(postId)) {
            const page = $.root().html()
            const match = page?.match(/postID.*\D(\d+)/)
            if (match != null && match[1]) {
                postId = Number(match[1]?.trim())
            }
        }

        if (!postId || isNaN(postId)) {
            throw new Error(`Unable to fetch numeric postId for this item! (path:${path} slug:${slug})`)
        }

        return postId.toString()
    }

    async getCloudflareBypassRequestAsync(): Promise<Request> {
        return App.createRequest({
            url: `${this.bypassPage || this.baseUrl}/`,
            method: 'GET',
            headers: {
                'referer': `${this.baseUrl}/`,
                'origin': `${this.baseUrl}/`,
                'user-agent': await this.requestManager.getDefaultUserAgent()
            }
        })
    }

    getCloudflareBypassRequest(): Request {
        return App.createRequest({
            url: `${this.bypassPage || this.baseUrl}/`,
            method: 'GET',
            headers: {
                'referer': `${this.baseUrl}/`,
                'origin': `${this.baseUrl}/`
            }
        })
    }

    checkResponseError(response: Response): void {
        const status = response.status
        switch (status) {
            case 403:
            case 503:
                throw new Error(`CLOUDFLARE BYPASS ERROR:\nPlease go to the homepage of <${this.baseUrl}> and press the cloud icon.`)
            case 404:
                throw new Error(`The requested page ${response.request.url} was not found!`)
        }
        if (status >= 400) {
            throw new Error(`HTTP ${status} for ${response.request.url}`)
        }
    }
}
