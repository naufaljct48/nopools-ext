import {
    Chapter,
    ChapterDetails,
    PartialSourceManga,
    SourceManga,
    Tag,
    TagSection
} from '@paperback/types'
import { normalizeUrl, parseDate, parseStatus, stripHtml, WEBSITE_BASE } from './IkiruHelper'

export const parseMangaList = (items: any[], baseUrl: string = WEBSITE_BASE): PartialSourceManga[] => {
    const results: PartialSourceManga[] = []
    const seen: Record<string, boolean> = {}

    for (const raw of items ?? []) {
        // `/api/public/manga/featured` wraps the manga object under `.manga`
        const item = raw?.manga && typeof raw.manga === 'object' ? raw.manga : raw
        if (!item) continue

        // Skip text-only novels in manga reader
        if (String(item.type ?? '').toUpperCase() === 'NOVEL') continue

        const slug = String(item.slug ?? '').trim()
        const title = String(item.title ?? '').trim()
        if (!slug || !title || seen[slug]) continue
        seen[slug] = true

        const image = normalizeUrl(item.coverUrl || item.img || item.thumb || item.featuredImage || item.cover || '', baseUrl)

        const parts: string[] = []
        const latestCh = (typeof item.latestChapter === 'object' && item.latestChapter !== null)
            ? item.latestChapter.number
            : (item.latestChapter ?? item.chap ?? item.lastChapter?.number ?? item.chapters?.[0]?.n ?? item.chapters?.[0]?.number ?? item.chapter?.[0]?.number)
        if (latestCh !== undefined && latestCh !== null && latestCh !== '') {
            parts.push(`Ch. ${latestCh}`)
        } else if (item.chaptersCount) {
            parts.push(`${item.chaptersCount} Ch`)
        }
        const score = Number(item.rating ?? raw?.score ?? item.metadata?.score ?? 0)
        if (score > 0) parts.push(`★ ${score}`)

        results.push(App.createPartialSourceManga({
            mangaId: slug,
            image,
            title,
            subtitle: parts.join(' • ')
        }))
    }

    return results
}

export const parseMangaDetails = (data: any, mangaId: string, baseUrl: string = WEBSITE_BASE): SourceManga => {
    const meta = data?.metadata ?? {}
    const titles: string[] = []
    if (data?.title) titles.push(String(data.title).trim())
    const altList = Array.isArray(data?.altTitles) ? data.altTitles : (Array.isArray(meta.alternateTitles) ? meta.alternateTitles : [])
    for (const alt of altList) {
        const clean = String(alt ?? '').trim()
        if (clean && !titles.includes(clean)) titles.push(clean)
    }
    if (titles.length === 0) titles.push(mangaId)

    const creators = Array.isArray(data?.creators) ? data.creators : []
    const creatorAuthors = creators
        .filter((c: any) => String(c?.role ?? '').toLowerCase() === 'author')
        .map((c: any) => String(c?.name ?? '').trim())
        .filter((x: string) => x.length > 0)
    const creatorArtists = creators
        .filter((c: any) => String(c?.role ?? '').toLowerCase() === 'artist')
        .map((c: any) => String(c?.name ?? '').trim())
        .filter((x: string) => x.length > 0)

    const metaAuthors = (Array.isArray(meta.author) ? meta.author : [])
        .map((a: any) => String(a?.name ?? '').trim())
        .filter((x: string) => x.length > 0)
    const metaArtists = (Array.isArray(meta.artist) ? meta.artist : [])
        .map((a: any) => String(a?.name ?? '').trim())
        .filter((x: string) => x.length > 0)

    const authorStr = typeof data?.author === 'string' ? data.author.trim() : ''
    const artistStr = typeof data?.artist === 'string' ? data.artist.trim() : ''
    const author = authorStr || (creatorAuthors.length ? creatorAuthors.join(', ') : (metaAuthors.length ? metaAuthors.join(', ') : 'Unknown'))
    const artist = artistStr || (creatorArtists.length ? creatorArtists.join(', ') : (metaArtists.length ? metaArtists.join(', ') : author))

    const genreTags: Tag[] = []
    const seenGenres: Record<string, boolean> = {}
    const genreObjs = Array.isArray(data?.genreObjects)
        ? data.genreObjects
        : (Array.isArray(data?.genreList)
            ? data.genreList
            : (Array.isArray(meta.genre) ? meta.genre : (Array.isArray(data?.genre) ? data.genre : [])))

    for (const g of genreObjs) {
        const label = String(g?.name ?? '').trim()
        const slug = String(g?.slug ?? '').trim() || label
        const id = slug ? `genre:${slug}` : ''
        if (!id || !label || seenGenres[id]) continue
        seenGenres[id] = true
        genreTags.push(App.createTag({ id, label }))
    }

    if (genreTags.length === 0) {
        const genreStrings = Array.isArray(data?.genres) ? data.genres : (Array.isArray(data?.genreNames) ? data.genreNames : [])
        for (const g of genreStrings) {
            const label = String(g ?? '').trim()
            if (!label) continue
            const id = `genre:${label.toLowerCase().replace(/\s+/g, '-')}`
            if (seenGenres[id]) continue
            seenGenres[id] = true
            genreTags.push(App.createTag({ id, label }))
        }
    }

    return App.createSourceManga({
        id: mangaId,
        mangaInfo: App.createMangaInfo({
            titles,
            image: normalizeUrl(data?.coverUrl || data?.img || data?.thumb || data?.featuredImage || data?.cover || '', baseUrl),
            status: parseStatus(data?.status),
            author,
            artist,
            desc: stripHtml(data?.synopsis ?? data?.description ?? ''),
            tags: [
                App.createTagSection({
                    id: 'genres',
                    label: 'Genres',
                    tags: genreTags
                })
            ]
        })
    })
}

export const parseChapterList = (chaptersRaw: any[], mangaId: string): Chapter[] => {
    const chapters: Chapter[] = []
    const seen: Record<string, boolean> = {}
    let sortingIndex = 0

    for (const ch of chaptersRaw ?? []) {
        const num = ch?.chapterNumber ?? ch?.number
        if (num === undefined || num === null || num === '') continue
        const id = String(num).trim()
        if (!id || seen[id]) continue
        seen[id] = true

        const chapNum = parseFloat(id)
        chapters.push(App.createChapter({
            id,
            chapNum: isNaN(chapNum) ? 0 : chapNum,
            name: String(ch?.title ?? '').trim() || `Chapter ${id}`,
            time: parseDate(ch?.publishedAt || ch?.createdAt || ch?.updatedAt || ''),
            langCode: '🇮🇩',
            volume: 0,
            group: '',
            sortingIndex: sortingIndex--
        }))
    }

    if (chapters.length === 0) {
        throw new Error(`Couldn't find any chapters for mangaId: ${mangaId}!`)
    }

    return chapters
}

export const parseChapterDetails = (data: any, mangaId: string, chapterId: string, baseUrl: string = WEBSITE_BASE): ChapterDetails => {
    const rawPages = Array.isArray(data?.pages)
        ? data.pages.slice()
        : (Array.isArray(data?.medias) ? data.medias.slice() : [])
    rawPages.sort((a: any, b: any) => Number(a?.pageNumber ?? 0) - Number(b?.pageNumber ?? 0))

    const pages: string[] = rawPages
        .map((m: any) => normalizeUrl(m?.imageUrl || m?.filePath || m?.url || '', baseUrl))
        .filter((p: string) => p.length > 0)

    if (pages.length === 0) {
        throw new Error(`Failed to find any pages for chapter ${chapterId} of manga ${mangaId}`)
    }

    return App.createChapterDetails({
        id: chapterId,
        mangaId,
        pages
    })
}

export const parseSearchTags = (allGenres: any[]): TagSection[] => {
    const genreTags: Tag[] = (allGenres ?? [])
        .filter((g: any) => g?.seriesCount === undefined || Number(g.seriesCount) > 0)
        .map((g: any) => {
            const label = String(g?.name ?? '').trim()
            const slug = String(g?.slug ?? '').trim() || label
            return {
                id: slug ? `genre:${slug}` : '',
                label
            }
        })
        .filter((t: Tag) => t.id.length > 0 && t.label.length > 0)
        .sort((a: Tag, b: Tag) => a.label.localeCompare(b.label))
        .map((t: Tag) => App.createTag(t))

    const sections: TagSection[] = []
    if (genreTags.length > 0) {
        sections.push(App.createTagSection({
            id: 'genres',
            label: 'Genres',
            tags: genreTags
        }))
    }

    sections.push(App.createTagSection({
        id: 'type',
        label: 'Type',
        tags: [
            { id: 'type:Manga', label: 'Manga' },
            { id: 'type:Manhwa', label: 'Manhwa' },
            { id: 'type:Manhua', label: 'Manhua' }
        ].map(t => App.createTag(t))
    }))

    sections.push(App.createTagSection({
        id: 'status',
        label: 'Status',
        tags: [
            { id: 'status:Ongoing', label: 'Ongoing' },
            { id: 'status:Completed', label: 'Completed' },
            { id: 'status:Hiatus', label: 'Hiatus' }
        ].map(t => App.createTag(t))
    }))

    return sections
}
