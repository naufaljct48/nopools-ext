import {
    Chapter,
    ChapterDetails,
    PartialSourceManga,
    SourceManga,
    Tag,
    TagSection
} from '@paperback/types'
import {
    buildChapterId,
    cleanText,
    normalizeUrl,
    parseStatus,
    parseTimestamp,
    pickThumbnail
} from './KomikuHelper'

const extractPerson = (comic: any, keys: string[]): string => {
    const fields = comic?.fields
    if (fields && typeof fields === 'object') {
        for (const key of keys) {
            const val = fields[key]
            if (typeof val === 'string' && val.trim() && val.trim() !== '-') {
                return cleanText(val)
            }
            if (Array.isArray(val) && val.length > 0) {
                const names = val
                    .map((item: any) => cleanText(typeof item === 'object' ? (item?.name ?? item?.label ?? '') : item))
                    .filter((s: string) => s.length > 0 && s !== '-')
                if (names.length > 0) return names.join(', ')
            }
        }
    }

    const terms = comic?.terms
    if (terms && typeof terms === 'object') {
        for (const key of keys) {
            const list = terms[key]
            if (Array.isArray(list) && list.length > 0) {
                const names = list
                    .map((item: any) => cleanText(typeof item === 'object' ? (item?.name ?? '') : item))
                    .filter((s: string) => s.length > 0 && s !== '-')
                if (names.length > 0) return names.join(', ')
            }
        }
    }

    return ''
}

export const parseMangaList = (items: any[]): PartialSourceManga[] => {
    const results: PartialSourceManga[] = []
    const seen: Record<string, boolean> = {}

    for (const item of items ?? []) {
        const slug = String(item?.slug ?? '').trim()
        const title = cleanText(item?.title ?? '')
        if (!slug || !title || seen[slug]) continue
        seen[slug] = true

        const parts: string[] = []
        const latestNum = item?.latest_chapter?.number
        if (latestNum !== undefined && latestNum !== null && latestNum !== '') {
            parts.push(`Ch. ${latestNum}`)
        }
        const ratingRaw = item?.stats?.rating_avg
        const rating = ratingRaw !== undefined && ratingRaw !== null ? Number(ratingRaw) : 0
        if (!isNaN(rating) && rating > 0) {
            parts.push(`★ ${rating.toFixed(1)}`)
        }

        results.push(App.createPartialSourceManga({
            mangaId: slug,
            image: pickThumbnail(item?.thumbnail),
            title,
            subtitle: parts.join(' • ')
        }))
    }

    return results
}

export const parseMangaDetails = (comic: any, mangaId: string): SourceManga => {
    const titles: string[] = []
    const mainTitle = cleanText(comic?.title ?? '')
    if (mainTitle) titles.push(mainTitle)

    if (Array.isArray(comic?.alt_titles)) {
        for (const alt of comic.alt_titles) {
            const clean = cleanText(alt)
            if (clean && !titles.includes(clean)) titles.push(clean)
        }
    }
    if (titles.length === 0) titles.push(mangaId)

    const creator = typeof comic?.creator === 'string'
        ? cleanText(comic.creator)
        : cleanText(comic?.creator?.display_name ?? comic?.creator?.name ?? '')
    const author = extractPerson(comic, ['author', 'authors', 'pengarang', 'writer']) || creator || 'Unknown'
    const artist = extractPerson(comic, ['artist', 'artists', 'ilustrator']) || author

    const genreTags: Tag[] = []
    const seenGenres: Record<string, boolean> = {}
    const rawGenres = Array.isArray(comic?.genres)
        ? comic.genres
        : (Array.isArray(comic?.terms?.genre) ? comic.terms.genre : [])

    for (const g of rawGenres) {
        const slug = String(g?.slug ?? '').trim()
        const label = cleanText(g?.name ?? '')
        if (!slug || !label || seenGenres[slug]) continue
        seenGenres[slug] = true
        genreTags.push(App.createTag({ id: `genre:${slug}`, label }))
    }

    const tagSections: TagSection[] = genreTags.length > 0
        ? [App.createTagSection({ id: 'genre', label: 'Genres', tags: genreTags })]
        : []

    return App.createSourceManga({
        id: mangaId,
        mangaInfo: App.createMangaInfo({
            titles,
            image: pickThumbnail(comic?.thumbnail),
            status: parseStatus(comic?.status),
            author,
            artist,
            desc: cleanText(comic?.synopsis ?? comic?.summary ?? ''),
            tags: tagSections
        })
    })
}

export const parseChapterList = (chaptersRaw: any[], mangaId: string): Chapter[] => {
    const chapters: Chapter[] = []
    const seen: Record<string, boolean> = {}
    let sortingIndex = 0

    // API returns chapters oldest-first; reverse so newest is first with sortingIndex descending from 0
    for (const ch of (chaptersRaw ?? []).slice().reverse()) {
        const rawNum = ch?.number
        if (rawNum === undefined || rawNum === null || rawNum === '') continue

        const id = buildChapterId(mangaId, rawNum)
        if (seen[id]) continue
        seen[id] = true

        const chapNum = Number(rawNum)
        const baseName = cleanText(ch?.title ?? '') || `Chapter ${rawNum}`
        const name = ch?.is_premium ? `🔒 ${baseName}` : baseName

        chapters.push(App.createChapter({
            id,
            chapNum: isNaN(chapNum) ? 0 : chapNum,
            name,
            time: parseTimestamp(ch?.published_at),
            langCode: '🇮🇩',
            volume: 0,
            group: '',
            sortingIndex: sortingIndex--
        }))
    }

    if (chapters.length === 0) {
        throw new Error(`Couldn't find any chapters for mangaId: ${mangaId}`)
    }

    return chapters
}

export const parseChapterDetails = (data: any, mangaId: string, chapterId: string): ChapterDetails => {
    const rawPages = Array.isArray(data?.pages) ? data.pages.slice() : []
    rawPages.sort((a: any, b: any) => {
        const diff = Number(a?.page_number ?? 0) - Number(b?.page_number ?? 0)
        return diff !== 0 ? diff : Number(a?.part ?? 0) - Number(b?.part ?? 0)
    })

    const pages: string[] = rawPages
        .map((p: any) => normalizeUrl(typeof p === 'string' ? p : (p?.src ?? p?.url ?? '')))
        .filter((u: string) => u.length > 0)

    if (pages.length === 0) {
        const reason = data?.is_premium ? ' (premium chapter)' : ''
        throw new Error(`Failed to find any pages for chapter ${chapterId} of manga ${mangaId}${reason}`)
    }

    return App.createChapterDetails({
        id: chapterId,
        mangaId,
        pages
    })
}

export const parseSearchTags = (taxonomies: any[]): TagSection[] => {
    const sections: TagSection[] = []

    const genreTax = (Array.isArray(taxonomies) ? taxonomies : []).find((t: any) => t?.key === 'genre')
    const seenGenres: Record<string, boolean> = {}
    const genreTags: Tag[] = []

    for (const term of Array.isArray(genreTax?.terms) ? genreTax.terms : []) {
        if (Number(term?.object_count ?? 0) <= 0) continue
        const slug = String(term?.slug ?? '').trim()
        const label = cleanText(term?.name ?? '')
        if (!slug || !label || seenGenres[slug]) continue
        seenGenres[slug] = true
        genreTags.push(App.createTag({ id: `genre:${slug}`, label }))
    }

    genreTags.sort((a, b) => a.label.localeCompare(b.label))

    if (genreTags.length > 0) {
        sections.push(App.createTagSection({
            id: 'genre',
            label: 'Genres',
            tags: genreTags
        }))
    }

    sections.push(App.createTagSection({
        id: 'type',
        label: 'Type',
        tags: [
            { id: 'type:manga', label: 'Manga' },
            { id: 'type:manhwa', label: 'Manhwa' },
            { id: 'type:manhua', label: 'Manhua' }
        ].map(t => App.createTag(t))
    }))

    sections.push(App.createTagSection({
        id: 'status',
        label: 'Status',
        tags: [
            { id: 'status:ongoing', label: 'Ongoing' },
            { id: 'status:completed', label: 'Completed' },
            { id: 'status:hiatus', label: 'Hiatus' }
        ].map(t => App.createTag(t))
    }))

    sections.push(App.createTagSection({
        id: 'sort',
        label: 'Sort By',
        tags: [
            { id: 'sort:latest', label: 'Latest' },
            { id: 'sort:popular', label: 'Popular' },
            { id: 'sort:trending', label: 'Trending' },
            { id: 'sort:new', label: 'New' },
            { id: 'sort:title', label: 'A-Z' }
        ].map(t => App.createTag(t))
    }))

    return sections
}
