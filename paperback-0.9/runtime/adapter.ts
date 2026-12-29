// Must load before any legacy source class is constructed so globalThis.App exists
import { LegacyRequestManager, convert08RequestTo09Request } from './app'
import {
    DiscoverSectionType,
    type AdvancedSearchForm,
    type Chapter,
    type ChapterDetails,
    type ChapterProviding,
    type CloudflareBypassRequestProviding,
    type ContentRating,
    type Cookie,
    type DiscoverSection,
    type DiscoverSectionItem,
    type DiscoverSectionProviding,
    type Extension,
    type Form,
    type Metadata,
    type PagedResults,
    type Request,
    type SearchQuery,
    type SearchResultItem,
    type SearchResultsProviding,
    type SettingsFormProviding,
    type SortingOption,
    type SourceManga,
    type TagSection
} from '@paperback/types'
import type {
    Chapter as LegacyChapter,
    ChapterDetails as LegacyChapterDetails,
    HomeSection as LegacyHomeSection,
    PagedResults as LegacyPagedResults,
    PartialSourceManga as LegacyPartialSourceManga,
    Request as LegacyRequest,
    SearchRequest as LegacySearchRequest,
    SourceManga as LegacySourceManga,
    TagSection as LegacyTagSection
} from '@paperback/types/lib/compat/0.8/index.js'
import {
    FilterForm,
    extractChosenTagIds,
    sectionKey,
    sectionTitle,
    toLegacyQuery
} from './filters'
import { decodeId, encodeId } from './ids'
import { REVISION, mapContentRating, type LegacySourceInfo } from './info'
import { ratingFor } from './rating'

export interface LegacySourceInstance {
    readonly requestManager: unknown
    getMangaDetails(mangaId: string): Promise<LegacySourceManga>
    getChapters(mangaId: string): Promise<LegacyChapter[]>
    getChapterDetails(mangaId: string, chapterId: string): Promise<LegacyChapterDetails>
    getSearchResults(query: LegacySearchRequest, metadata: unknown): Promise<LegacyPagedResults>
    getSearchTags?(): Promise<LegacyTagSection[]>
    getHomePageSections?(sectionCallback: (section: LegacyHomeSection) => void): Promise<void>
    getViewMoreItems?(homepageSectionId: string, metadata: unknown): Promise<LegacyPagedResults>
    getMangaShareUrl?(mangaId: string): string
    getCloudflareBypassRequestAsync?(): Promise<LegacyRequest>
    getCloudflareBypassRequest?(): LegacyRequest
}

export interface AdapterOptions {
    many?: string[]
    exclude?: string[]
    sort?: boolean
    language?: string
    settings?: () => Form
}

export type AdaptedExtension = Extension &
    SearchResultsProviding &
    ChapterProviding &
    DiscoverSectionProviding &
    CloudflareBypassRequestProviding &
    Partial<SettingsFormProviding>

interface LegacyHomeSectionWithType extends LegacyHomeSection {
    type?: string
}

interface StoredSectionMeta {
    id: string
    title: string
    type: DiscoverSectionType
    hasMore: boolean
}

interface StoredDiscoverState {
    version: string
    sections: StoredSectionMeta[]
}

interface LoadedHomeSection extends StoredSectionMeta {
    items: LegacyPartialSourceManga[]
}

interface LoadedHome {
    sections: LoadedHomeSection[]
    allHadItems: boolean
}

const DISCOVER_STATE_KEY = 'nopools_discover_sections'
const GENRES_SECTION_ID = 'nopools_genres'
const HOME_CACHE_TTL_MS = 60_000

const GENRES_SECTION: DiscoverSection = {
    id: GENRES_SECTION_ID,
    title: 'Genre',
    type: DiscoverSectionType.genres
}

const FLAG_TO_LANG: Record<string, string> = {
    '🇬🇧': 'en',
    '🇮🇩': 'id',
    '🇸🇦': 'ar',
    '🇩🇪': 'de',
    '🇪🇸': 'es',
    '🇲🇽': 'es-419',
    '🇫🇷': 'fr',
    '🇮🇹': 'it',
    '🇯🇵': 'ja',
    '🇰🇷': 'ko',
    '🇵🇱': 'pl',
    '🇧🇷': 'pt-BR',
    '🇷🇺': 'ru',
    '🇹🇭': 'th',
    '🇹🇷': 'tr',
    '🇺🇦': 'uk',
    '🇻🇳': 'vi',
    '🇨🇳': 'zh',
    '🇭🇰': 'zh-HK'
}

const LANG_ALIASES: Record<string, string> = {
    'pt-br': 'pt-BR',
    'zh-hk': 'zh-HK'
}

interface PagedMetadataEnvelope {
    next: unknown
    seen: string[]
}

const EMPTY_PERSON_VALUES = new Set(['', 'unknown', '-', 'n/a'])
const WEBTOON_LABELS = new Set(['manhwa', 'manhua', 'webtoon'])

function mapHomeSectionType(type: string | undefined): DiscoverSectionType {
    switch (type) {
        case 'featured':
            return DiscoverSectionType.featured
        case 'singleRowLarge':
            return DiscoverSectionType.prominentCarousel
        default:
            return DiscoverSectionType.simpleCarousel
    }
}

function cleanPerson(value: string | undefined): string | undefined {
    const trimmed = String(value ?? '').trim()
    if (EMPTY_PERSON_VALUES.has(trimmed.toLowerCase())) {
        return undefined
    }
    return trimmed
}

function mapLangCode(raw: string | undefined, fallback: string): string {
    const trimmed = String(raw ?? '').trim()
    if (!trimmed) return fallback
    const mapped = FLAG_TO_LANG[trimmed] ?? trimmed
    return LANG_ALIASES[mapped.toLowerCase()] ?? mapped
}

function normalizeForChapterCompare(value: string): string {
    const tokens = value.toLowerCase().match(/[0-9]+(?:\.[0-9]+)*|[\p{L}\p{N}]+/gu)
    return tokens ? tokens.join('') : ''
}

function matchesChapterSuffix(rest: string, chapNum: number): boolean {
    const match = rest.match(/^(?:chapter|ch)?(\d+(?:\.\d+)?)$/)
    if (!match?.[1]) return false
    return Number(match[1]) === chapNum
}

function collectChapterTitlePrefixes(sourceManga: SourceManga, decodedMangaId: string): string[] {
    const prefixes: string[] = []
    const seen = new Set<string>()
    const add = (raw: unknown): void => {
        if (typeof raw !== 'string') return
        const normalized = normalizeForChapterCompare(raw)
        if (!normalized || seen.has(normalized)) return
        seen.add(normalized)
        prefixes.push(normalized)
    }

    const info = sourceManga?.mangaInfo as Partial<SourceManga['mangaInfo']> | undefined
    add(info?.primaryTitle)
    if (Array.isArray(info?.secondaryTitles)) {
        for (const alt of info.secondaryTitles) {
            add(alt)
        }
    }
    add(decodedMangaId)
    return prefixes
}

function isRedundantChapterTitle(name: string, chapNum: number, prefixes: string[]): boolean {
    const normalized = normalizeForChapterCompare(name)
    if (!normalized) return false
    if (matchesChapterSuffix(normalized, chapNum)) return true
    for (const prefix of prefixes) {
        if (normalized.startsWith(prefix) && matchesChapterSuffix(normalized.slice(prefix.length), chapNum)) {
            return true
        }
    }
    return false
}

function unwrapPagedMetadata(metadata: unknown): { legacyMetadata: unknown, previousSeen: Set<string> } {
    if (
        metadata &&
        typeof metadata === 'object' &&
        !Array.isArray(metadata) &&
        'next' in metadata &&
        'seen' in metadata &&
        Object.keys(metadata).length === 2
    ) {
        const rawSeen = (metadata as PagedMetadataEnvelope).seen
        if (Array.isArray(rawSeen) && rawSeen.every((entry): entry is string => typeof entry === 'string')) {
            return {
                legacyMetadata: (metadata as PagedMetadataEnvelope).next,
                previousSeen: new Set(rawSeen)
            }
        }
    }
    return { legacyMetadata: metadata, previousSeen: new Set<string>() }
}

function wrapPagedMetadata(next: unknown, seen: string[]): Metadata {
    return { next, seen } as Metadata
}

function parseValidDate(raw: unknown): Date | undefined {
    if (raw instanceof Date) {
        return Number.isNaN(raw.getTime()) ? undefined : raw
    }
    if (typeof raw === 'string' || typeof raw === 'number') {
        const parsed = new Date(raw)
        return Number.isNaN(parsed.getTime()) ? undefined : parsed
    }
    return undefined
}

function mapDiscoverItems(
    rawItems: LegacyPartialSourceManga[],
    type: DiscoverSectionType,
    contentRating: ContentRating,
    previousSeen?: Set<string>
): { items: DiscoverSectionItem[], pageIds: string[] } {
    const seen = new Set<string>()
    const pageIds: string[] = []
    const items: DiscoverSectionItem[] = []

    for (const raw of rawItems) {
        const rawId = String(raw?.mangaId ?? '').trim()
        const title = String(raw?.title ?? '').trim()
        if (!rawId || !title) continue

        const mangaId = encodeId(rawId)
        if (seen.has(mangaId)) continue
        seen.add(mangaId)
        pageIds.push(mangaId)

        if (previousSeen?.has(mangaId)) continue

        const imageUrl = String(raw?.image ?? '')
        const subtitle = String(raw?.subtitle ?? '').trim()

        if (type === DiscoverSectionType.featured) {
            items.push({
                type: 'featuredCarouselItem',
                mangaId,
                title,
                imageUrl,
                ...(subtitle ? { supertitle: subtitle } : {}),
                contentRating
            })
        } else if (type === DiscoverSectionType.prominentCarousel) {
            items.push({
                type: 'prominentCarouselItem',
                mangaId,
                title,
                imageUrl,
                ...(subtitle ? { subtitle } : {}),
                contentRating
            })
        } else {
            items.push({
                type: 'simpleCarouselItem',
                mangaId,
                title,
                imageUrl,
                ...(subtitle ? { subtitle } : {}),
                contentRating
            })
        }
    }

    return { items, pageIds }
}

function isStoredDiscoverState(value: unknown): value is StoredDiscoverState {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false
    const record = value as Record<string, unknown>
    return typeof record.version === 'string' && Array.isArray(record.sections)
}

class LegacyAdapter
    implements
        Extension,
        SearchResultsProviding,
        ChapterProviding,
        DiscoverSectionProviding,
        CloudflareBypassRequestProviding
{
    private readonly createLegacy: () => LegacySourceInstance
    private readonly info: LegacySourceInfo
    private readonly options: AdapterOptions
    private readonly sourceRating: ContentRating
    private readonly versionKey: string
    private readonly manySet: Set<string>
    private readonly defaultLangCode: string

    private legacyInstance?: LegacySourceInstance
    private manager?: LegacyRequestManager
    private homeCache?: { promise: Promise<LoadedHome>, at: number }
    private sectionMetaMap = new Map<string, StoredSectionMeta>()
    private tagSectionsCache?: LegacyTagSection[]
    private tagSectionsPromise?: Promise<LegacyTagSection[]>
    private tagLabelMap?: Map<string, string>

    declare getSortingOptions?: (query: SearchQuery<Metadata>) => Promise<SortingOption[]>
    declare getSettingsForm?: () => Promise<Form>

    constructor(
        createLegacy: () => LegacySourceInstance,
        info: LegacySourceInfo,
        options: AdapterOptions
    ) {
        this.createLegacy = createLegacy
        this.info = info
        this.options = options
        this.sourceRating = mapContentRating(info.contentRating)
        this.versionKey = `${info.version}-rev.${REVISION}`
        this.manySet = new Set(options.many ?? [])
        this.defaultLangCode = options.language && options.language !== 'multi' ? options.language : 'id'

        if (options.sort) {
            this.getSortingOptions = async () => this.buildSortingOptions()
        }

        if (options.settings) {
            const createForm = options.settings
            this.getSettingsForm = async () => createForm()
        }
    }

    private getLegacy(): LegacySourceInstance {
        if (!this.legacyInstance) {
            const instance = this.createLegacy()
            this.legacyInstance = instance
            if (instance.requestManager instanceof LegacyRequestManager) {
                this.manager = instance.requestManager
                this.manager.bypassRequest = () => this.buildBypassRequest()
            }
        }
        return this.legacyInstance
    }

    private async buildBypassRequest(): Promise<Request> {
        const legacy = this.getLegacy()
        try {
            if (legacy.getCloudflareBypassRequestAsync) {
                return convert08RequestTo09Request(await legacy.getCloudflareBypassRequestAsync())
            }
            if (legacy.getCloudflareBypassRequest) {
                return convert08RequestTo09Request(legacy.getCloudflareBypassRequest())
            }
        } catch {
            // Fall back to the configured site URL
        }
        return {
            url: this.info.websiteBaseURL ? `${this.info.websiteBaseURL}/` : '',
            method: 'GET'
        }
    }

    private async runLegacy<T>(
        fn: (legacy: LegacySourceInstance) => Promise<T>,
        isEmpty?: (result: T) => boolean
    ): Promise<T> {
        const legacy = this.getLegacy()
        const start = Date.now()

        try {
            const result = await fn(legacy)
            if (isEmpty && isEmpty(result) && this.manager?.challenge && this.manager.challenge.at >= start) {
                throw this.manager.challenge.error
            }
            return result
        } catch (error) {
            if (this.manager?.challenge && this.manager.challenge.at >= start) {
                throw this.manager.challenge.error
            }
            throw error
        }
    }

    async initialise(): Promise<void> {
        this.getLegacy()
        this.manager?.register()
    }

    private readStoredSections(): StoredSectionMeta[] | undefined {
        const raw = Application.getState(DISCOVER_STATE_KEY)
        if (!isStoredDiscoverState(raw) || raw.version !== this.versionKey || raw.sections.length === 0) {
            return undefined
        }

        const valid: StoredSectionMeta[] = []
        for (const entry of raw.sections) {
            if (
                entry &&
                typeof entry.id === 'string' &&
                typeof entry.title === 'string' &&
                typeof entry.type === 'number' &&
                typeof entry.hasMore === 'boolean'
            ) {
                valid.push(entry)
            }
        }
        return valid.length > 0 ? valid : undefined
    }

    private rememberSectionMeta(sections: StoredSectionMeta[]): void {
        this.sectionMetaMap.clear()
        for (const section of sections) {
            this.sectionMetaMap.set(section.id, section)
        }
    }

    private loadHome(): Promise<LoadedHome> {
        const now = Date.now()
        if (this.homeCache && now - this.homeCache.at < HOME_CACHE_TTL_MS) {
            return this.homeCache.promise
        }

        const promise = this.fetchHome()
        this.homeCache = { promise, at: now }
        promise.catch(() => {
            if (this.homeCache?.promise === promise) {
                this.homeCache = undefined
            }
        })
        return promise
    }

    private async fetchHome(): Promise<LoadedHome> {
        return this.runLegacy(
            async (legacy) => {
                if (!legacy.getHomePageSections) {
                    return { sections: [], allHadItems: false }
                }

                const order: string[] = []
                const byId = new Map<string, LegacyHomeSectionWithType>()

                await legacy.getHomePageSections((section) => {
                    const id = String(section?.id ?? '').trim()
                    if (!id) return
                    if (!byId.has(id)) {
                        order.push(id)
                    }
                    byId.set(id, section as LegacyHomeSectionWithType)
                })

                const announced = order
                    .map((id) => byId.get(id))
                    .filter((s): s is LegacyHomeSectionWithType => s !== undefined)

                const allHadItems = announced.length > 0 &&
                    announced.every((s) => Array.isArray(s.items) && s.items.length > 0)

                const sections: LoadedHomeSection[] = []
                for (const section of announced) {
                    const items = Array.isArray(section.items) ? [...section.items] : []
                    const hasMore = Boolean(section.containsMoreItems)
                    if (items.length === 0 && !hasMore) continue

                    sections.push({
                        id: encodeId(section.id),
                        title: section.title,
                        type: mapHomeSectionType(section.type),
                        hasMore,
                        items
                    })
                }

                return { sections, allHadItems }
            },
            (home) => home.sections.every((s) => s.items.length === 0)
        )
    }

    private async loadSearchTags(): Promise<LegacyTagSection[]> {
        if (this.tagSectionsCache) {
            return this.tagSectionsCache
        }
        if (this.tagSectionsPromise) {
            return this.tagSectionsPromise
        }

        const promise = this.runLegacy(
            async (legacy) => (legacy.getSearchTags ? await legacy.getSearchTags() : []),
            (sections) => sections.length === 0
        )
        this.tagSectionsPromise = promise

        try {
            const sections = await promise
            const labels = new Map<string, string>()
            for (const section of sections) {
                for (const tag of section.tags ?? []) {
                    if (tag?.id && tag?.label) {
                        labels.set(String(tag.id), String(tag.label))
                    }
                }
            }
            this.tagSectionsCache = sections
            this.tagLabelMap = labels
            return sections
        } finally {
            if (this.tagSectionsPromise === promise) {
                this.tagSectionsPromise = undefined
            }
        }
    }

    private async buildSortingOptions(): Promise<SortingOption[]> {
        const sections = await this.loadSearchTags()
        const sortSection = sections.find((s) => sectionKey(s.label || s.id || '') === 'sort')
        const options: SortingOption[] = [{ id: 'default', label: 'Bawaan' }]
        const seen = new Set<string>(['default'])

        for (const tag of sortSection?.tags ?? []) {
            const rawId = String(tag?.id ?? '').trim()
            const label = String(tag?.label ?? '').trim()
            if (!rawId || rawId.endsWith(':') || !label) continue
            const id = encodeId(rawId)
            if (seen.has(id)) continue
            seen.add(id)
            options.push({ id, label })
        }

        return options
    }

    async getDiscoverSections(): Promise<DiscoverSection[]> {
        const stored = this.readStoredSections()
        if (stored) {
            this.rememberSectionMeta(stored)
            return [
                ...stored.map((s) => ({ id: s.id, title: s.title, type: s.type })),
                GENRES_SECTION
            ]
        }

        const home = await this.loadHome()
        const metaList: StoredSectionMeta[] = home.sections.map((s) => ({
            id: s.id,
            title: s.title,
            type: s.type,
            hasMore: s.hasMore
        }))
        this.rememberSectionMeta(metaList)

        if (home.allHadItems && metaList.length > 0) {
            const state: StoredDiscoverState = {
                version: this.versionKey,
                sections: metaList
            }
            Application.setState(state, DISCOVER_STATE_KEY)
        }

        return [
            ...metaList.map((s) => ({ id: s.id, title: s.title, type: s.type })),
            GENRES_SECTION
        ]
    }

    async getDiscoverSectionItems(
        section: DiscoverSection,
        metadata?: Metadata
    ): Promise<PagedResults<DiscoverSectionItem>> {
        if (section.id === GENRES_SECTION_ID) {
            const tagSections = await this.loadSearchTags()
            const genreSection = tagSections.find((s) => sectionKey(s.label || s.id || '') === 'genres')
            const seen = new Set<string>()
            const items: DiscoverSectionItem[] = []
            const genresMany = this.manySet.has('genres')

            for (const tag of genreSection?.tags ?? []) {
                const rawId = String(tag?.id ?? '').trim()
                const label = String(tag?.label ?? '').trim()
                if (!rawId || rawId.endsWith(':') || !label) continue
                const encoded = encodeId(rawId)
                if (seen.has(encoded)) continue
                seen.add(encoded)

                items.push({
                    type: 'genresCarouselItem',
                    name: label,
                    searchQuery: {
                        title: '',
                        metadata: {
                            genres: genresMany ? { [encoded]: 'included' } : [encoded]
                        }
                    },
                    contentRating: ratingFor([label], this.sourceRating)
                })
            }

            return { items }
        }

        let meta = this.sectionMetaMap.get(section.id)
        if (!meta) {
            const stored = this.readStoredSections()
            if (stored) {
                this.rememberSectionMeta(stored)
                meta = this.sectionMetaMap.get(section.id)
            }
        }
        if (!meta) {
            const home = await this.loadHome()
            this.rememberSectionMeta(
                home.sections.map((s) => ({
                    id: s.id,
                    title: s.title,
                    type: s.type,
                    hasMore: s.hasMore
                }))
            )
            meta = this.sectionMetaMap.get(section.id)
        }

        const itemRating = ratingFor([], this.sourceRating)

        if (meta?.hasMore) {
            const legacy = this.getLegacy()
            if (legacy.getViewMoreItems) {
                const rawSectionId = decodeId(section.id)
                const { legacyMetadata, previousSeen } = unwrapPagedMetadata(metadata)
                const paged = await this.runLegacy(
                    (src) => src.getViewMoreItems!(rawSectionId, legacyMetadata),
                    (res) => !res?.results?.length
                )
                const { items, pageIds } = mapDiscoverItems(paged?.results ?? [], section.type, itemRating, previousSeen)
                if (items.length === 0) {
                    return { items: [] }
                }
                return {
                    items,
                    ...(paged?.metadata != null
                        ? { metadata: wrapPagedMetadata(paged.metadata, pageIds) }
                        : {})
                }
            }
        }

        const home = await this.loadHome()
        const loaded = home.sections.find((s) => s.id === section.id)
        const { items } = mapDiscoverItems(loaded?.items ?? [], section.type, itemRating)
        return { items }
    }

    async getAdvancedSearchForm(query: SearchQuery<Metadata>): Promise<AdvancedSearchForm> {
        const sections = await this.loadSearchTags()
        return new FilterForm(sections, query.metadata, {
            many: this.options.many,
            exclude: this.options.exclude
        })
    }

    async getSearchResults(
        query: SearchQuery<Metadata>,
        metadata: Metadata | undefined,
        sortingOption: SortingOption | undefined
    ): Promise<PagedResults<SearchResultItem>> {
        const legacyQuery = toLegacyQuery(query, sortingOption)

        const chosenIds = extractChosenTagIds(query.metadata)
        const chosenLabels = chosenIds.map((id) => {
            const known = this.tagLabelMap?.get(id)
            if (known) return known
            return id.replace(/^genres?:/i, '').replace(/-/g, ' ')
        })
        const contentRating = ratingFor(chosenLabels, this.sourceRating)

        const { legacyMetadata, previousSeen } = unwrapPagedMetadata(metadata)
        const paged = await this.runLegacy(
            (legacy) => legacy.getSearchResults(legacyQuery, legacyMetadata),
            (res) => !res?.results?.length
        )

        const seen = new Set<string>()
        const pageIds: string[] = []
        const items: SearchResultItem[] = []
        for (const raw of paged?.results ?? []) {
            const rawId = String(raw?.mangaId ?? '').trim()
            const title = String(raw?.title ?? '').trim()
            if (!rawId || !title) continue

            const mangaId = encodeId(rawId)
            if (seen.has(mangaId)) continue
            seen.add(mangaId)
            pageIds.push(mangaId)

            if (previousSeen.has(mangaId)) continue

            const subtitle = String(raw?.subtitle ?? '').trim()
            items.push({
                mangaId,
                title,
                imageUrl: String(raw?.image ?? ''),
                ...(subtitle ? { subtitle } : {}),
                contentRating
            })
        }

        if (items.length === 0) {
            return { items: [] }
        }

        return {
            items,
            ...(paged?.metadata != null
                ? { metadata: wrapPagedMetadata(paged.metadata, pageIds) }
                : {})
        }
    }

    async getMangaDetails(mangaId: string): Promise<SourceManga> {
        const decodedId = decodeId(mangaId)
        const legacyManga = await this.runLegacy((legacy) => legacy.getMangaDetails(decodedId))
        const info = legacyManga.mangaInfo

        const titles: string[] = []
        for (const rawTitle of info.titles ?? []) {
            const trimmed = String(rawTitle ?? '').trim()
            if (trimmed && !titles.includes(trimmed)) {
                titles.push(trimmed)
            }
        }
        const primaryTitle = titles[0] ?? decodedId
        const secondaryTitles = titles.slice(1)

        const author = cleanPerson(info.author)
        const artist = cleanPerson(info.artist)

        const groupByKey = new Map<string, TagSection>()
        const seenTagIdsByKey = new Map<string, Set<string>>()
        const allTagLabels: string[] = []

        for (const section of info.tags ?? []) {
            const key = sectionKey(section.label || section.id || 'genres')
            let group = groupByKey.get(key)
            let seenIds = seenTagIdsByKey.get(key)

            for (const tag of section.tags ?? []) {
                const rawTagId = String(tag?.id ?? '').trim()
                const label = String(tag?.label ?? '').trim()
                if (label) allTagLabels.push(label)
                if (!rawTagId || !label) continue

                const encodedTagId = encodeId(rawTagId)
                if (!group || !seenIds) {
                    group = {
                        id: key,
                        title: sectionTitle(key, section.label || key),
                        tags: []
                    }
                    seenIds = new Set<string>()
                    groupByKey.set(key, group)
                    seenTagIdsByKey.set(key, seenIds)
                }

                if (seenIds.has(encodedTagId)) continue
                seenIds.add(encodedTagId)
                group.tags.push({ id: encodedTagId, title: label })
            }
        }

        const tagGroups = [...groupByKey.values()].filter((group) => group.tags.length > 0)
        const contentRating = ratingFor(allTagLabels, this.sourceRating)
        const isWebtoon = allTagLabels.some((label) => WEBTOON_LABELS.has(label.trim().toLowerCase()))

        const legacy = this.getLegacy()
        const shareUrl = typeof legacy.getMangaShareUrl === 'function'
            ? String(legacy.getMangaShareUrl(decodedId) ?? '').trim()
            : ''
        const rawStatus = String(info.status ?? '').trim()
        const status = rawStatus.toLowerCase() === 'unknown' ? '' : rawStatus

        return {
            mangaId,
            mangaInfo: {
                primaryTitle,
                secondaryTitles,
                thumbnailUrl: String(info.image ?? ''),
                synopsis: String(info.desc ?? ''),
                contentRating,
                ...(status ? { status } : {}),
                ...(author ? { author } : {}),
                ...(artist ? { artist } : {}),
                ...(tagGroups.length > 0 ? { tagGroups } : {}),
                ...(shareUrl ? { shareUrl } : {}),
                ...(isWebtoon ? { isWebtoon: true } : {})
            }
        }
    }

    async getChapters(sourceManga: SourceManga): Promise<Chapter[]> {
        const decodedMangaId = decodeId(sourceManga.mangaId)
        const legacyChapters = await this.runLegacy(
            (legacy) => legacy.getChapters(decodedMangaId),
            (list) => list.length === 0
        )

        const seen = new Set<string>()
        const deduped: Array<{ chapterId: string, raw: LegacyChapter }> = []
        let minSortIndex: number | undefined

        for (const raw of legacyChapters) {
            const rawId = String(raw?.id ?? '').trim()
            if (!rawId) continue

            const chapterId = encodeId(rawId)
            if (seen.has(chapterId)) continue
            seen.add(chapterId)

            if (typeof raw.sortingIndex === 'number' && Number.isFinite(raw.sortingIndex)) {
                minSortIndex = minSortIndex === undefined
                    ? raw.sortingIndex
                    : Math.min(minSortIndex, raw.sortingIndex)
            }

            deduped.push({ chapterId, raw })
        }

        const titlePrefixes = collectChapterTitlePrefixes(sourceManga, decodedMangaId)

        return deduped.map(({ chapterId, raw }) => {
            const chapNum = typeof raw.chapNum === 'number' && Number.isFinite(raw.chapNum)
                ? raw.chapNum
                : 0
            const publishDate = parseValidDate(raw.time)
            const volume = typeof raw.volume === 'number' && Number.isFinite(raw.volume) && raw.volume > 0
                ? raw.volume
                : undefined
            const version = String(raw.group ?? '').trim()
            const rawName = String(raw.name ?? '').trim()
            const title = rawName && !isRedundantChapterTitle(rawName, chapNum, titlePrefixes) ? rawName : undefined
            const sortingIndex = minSortIndex !== undefined &&
                typeof raw.sortingIndex === 'number' &&
                Number.isFinite(raw.sortingIndex)
                ? raw.sortingIndex - minSortIndex
                : undefined

            return {
                chapterId,
                sourceManga,
                chapNum,
                langCode: mapLangCode(raw.langCode, this.defaultLangCode),
                ...(title ? { title } : {}),
                ...(publishDate ? { publishDate } : {}),
                ...(volume !== undefined ? { volume } : {}),
                ...(version ? { version } : {}),
                ...(sortingIndex !== undefined ? { sortingIndex } : {})
            }
        })
    }

    async getChapterDetails(chapter: Chapter): Promise<ChapterDetails> {
        const decodedMangaId = decodeId(chapter.sourceManga.mangaId)
        const decodedChapterId = decodeId(chapter.chapterId)
        const details = await this.runLegacy(
            (legacy) => legacy.getChapterDetails(decodedMangaId, decodedChapterId),
            (res) => !res?.pages?.length
        )

        return {
            id: chapter.chapterId,
            mangaId: chapter.sourceManga.mangaId,
            pages: Array.isArray(details?.pages) ? details.pages : []
        }
    }

    async cloudflareBypassCompleted(
        _request: Request,
        cookies: Cookie[],
        _localStorage: Record<string, string>
    ): Promise<void> {
        this.getLegacy()
        this.manager?.saveCookies(cookies)
    }

    async saveCloudflareBypassCookies(cookies: Cookie[]): Promise<void> {
        this.getLegacy()
        this.manager?.saveCookies(cookies)
    }
}

export function createExtension(
    create: () => LegacySourceInstance,
    info: LegacySourceInfo,
    options: AdapterOptions = {}
): AdaptedExtension {
    return new LegacyAdapter(create, info, options)
}
