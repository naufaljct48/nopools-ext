import {
    Chapter,
    ChapterDetails,
    PartialSourceManga,
    SourceManga,
    Tag,
    TagSection
} from '@paperback/types'
import * as cheerio from 'cheerio'
import { decode as decodeHTMLEntity } from 'html-entities'
import { normalizeUrl, parseIsoDate, parseStatus } from './MGKomikHelper'

const cleanText = (raw: string): string => decodeHTMLEntity(String(raw ?? '')).replace(/\s+/g, ' ').trim()

const formatChapterSubtitle = (raw: string): string => {
    const cleaned = cleanText(raw)
    if (!cleaned) return ''
    const match = cleaned.match(/(\d+(?:\.\d+)?)/)
    if (match && match[1]) return `Ch. ${Number(match[1])}`
    return cleaned
}

const formatRatingSubtitle = (raw: string): string => {
    const cleaned = cleanText(raw)
    if (!cleaned) return ''
    const num = parseFloat(cleaned)
    if (isNaN(num) || num <= 0) return ''
    return `★ ${num}`
}

export const parseBrowseList = (html: string): PartialSourceManga[] => {
    const $ = cheerio.load(html || '')
    const results: PartialSourceManga[] = []
    const seen: Record<string, boolean> = {}

    for (const card of $('article.card').toArray()) {
        const $card = $(card)
        const slug = String($card.attr('data-slug') ?? '').trim()
        const title = cleanText($card.find('.card-title').first().text())
        if (!slug || !title || seen[slug]) continue
        seen[slug] = true

        // Direct child of a.card-cover avoids the country flag img inside span.card-flag
        const coverEl = $card.find('a.card-cover > img').first()
        const image = normalizeUrl(coverEl.attr('src') ?? coverEl.attr('data-src') ?? '')

        const chText = formatChapterSubtitle($card.find('.card-chapters .ch-pill').first().text())
        const ratingText = formatRatingSubtitle($card.find('.card-rating').first().text())
        const subtitleParts: string[] = []
        if (chText) subtitleParts.push(chText)
        if (ratingText) subtitleParts.push(ratingText)

        results.push(App.createPartialSourceManga({
            mangaId: slug,
            image,
            title,
            subtitle: subtitleParts.join(' • ')
        }))
    }

    return results
}

export const parseMangaDetails = (html: string, mangaId: string): SourceManga => {
    const $ = cheerio.load(html || '')

    const titles: string[] = []
    const mainTitle = cleanText($('h1.d-title').first().text())
    if (mainTitle) titles.push(mainTitle)

    for (const altEl of $('.info-alts li').toArray()) {
        const alt = cleanText($(altEl).text())
        if (alt && !titles.includes(alt)) titles.push(alt)
    }
    if (titles.length === 0) titles.push(mangaId)

    const coverEl = $('#dCover').first()
    const image = normalizeUrl(coverEl.attr('src') ?? coverEl.attr('data-src') ?? '')

    let author = ''
    let artist = ''
    for (const row of $('dl.info-table > div').toArray()) {
        const label = cleanText($(row).find('dt').first().text()).toLowerCase()
        const value = cleanText($(row).find('dd').first().text())
        if (!value || value === '-') continue
        if (label === 'author') author = value
        else if (label === 'artist') artist = value
    }

    const synParagraphs: string[] = []
    const $syn = $('.info-syn .syn-body').first()
    const pElements = $syn.find('p').toArray()
    if (pElements.length > 0) {
        for (const p of pElements) {
            const text = cleanText($(p).text())
            if (text) synParagraphs.push(text)
        }
    } else {
        const fallback = cleanText($syn.text())
        if (fallback) synParagraphs.push(fallback)
    }
    const desc = synParagraphs
        .join('\n\n')
        .replace(/<[^>]+>/g, '')
        .trim()

    let statusRaw = ''
    for (const badge of $('.d-badges').children().toArray()) {
        const cls = String($(badge).attr('class') ?? '')
        if (/\bst-(?:txt-)?/i.test(cls)) {
            statusRaw = cleanText($(badge).text())
            break
        }
    }

    const genreTags: Tag[] = []
    const seenGenres: Record<string, boolean> = {}
    for (const chip of $('.d-genres a.chip').toArray()) {
        const href = String($(chip).attr('href') ?? '')
        const match = href.match(/\/genre\/([^/?#]+)/i)
        const slug = match && match[1] ? match[1].trim() : ''
        const label = cleanText($(chip).text())
        if (!slug || !label || seenGenres[slug]) continue
        seenGenres[slug] = true
        genreTags.push(App.createTag({ id: `genre:${slug}`, label }))
    }

    return App.createSourceManga({
        id: mangaId,
        mangaInfo: App.createMangaInfo({
            titles,
            image,
            status: parseStatus(statusRaw),
            author: author || 'Unknown',
            artist: artist || 'Unknown',
            desc,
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

export const parseChapterList = (html: string, mangaId: string): Chapter[] => {
    const $ = cheerio.load(html || '')
    const chapters: Chapter[] = []
    const seen: Record<string, boolean> = {}
    let sortingIndex = 0

    for (const item of $('#chList > li').toArray()) {
        const $item = $(item)
        const href = String($item.find('a[href]').first().attr('href') ?? '').trim()
        const segments = href.replace(/[?#].*$/, '').replace(/\/+$/, '').split('/').filter(Boolean)
        const id = segments[segments.length - 1] ?? ''
        if (!id || seen[id]) continue
        seen[id] = true

        const rawNum = String($item.attr('data-n') ?? '').trim()
        const parsedNum = rawNum !== '' ? Number(rawNum) : NaN
        const name = cleanText($item.find('.ch-name').first().text())
        let chapNum = isNaN(parsedNum) ? 0 : parsedNum
        if (isNaN(parsedNum)) {
            const m = (name || id).match(/(\d+(?:\.\d+)?)/)
            if (m && m[1]) chapNum = Number(m[1])
        }

        const time = parseIsoDate($item.find('time[datetime]').first().attr('datetime') ?? '')

        chapters.push(App.createChapter({
            id,
            chapNum,
            name: name || `Chapter ${chapNum}`,
            time,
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

export const parseChapterDetails = (html: string, mangaId: string, chapterId: string): ChapterDetails => {
    const $ = cheerio.load(html || '')
    const pages: string[] = []
    const seen: Record<string, boolean> = {}

    for (const img of $('figure.rd-page img').toArray()) {
        const $img = $(img)
        const src = normalizeUrl($img.attr('src') ?? $img.attr('data-src') ?? '')
        if (!src || seen[src]) continue
        seen[src] = true
        pages.push(src)
    }

    if (pages.length === 0) {
        throw new Error(`Couldn't find any pages for chapter ${chapterId} of manga ${mangaId}`)
    }

    return App.createChapterDetails({
        id: chapterId,
        mangaId,
        pages
    })
}

export const parseSearchTags = (html: string): TagSection[] => {
    const $ = cheerio.load(html || '')
    const sections: TagSection[] = []

    const genres: Tag[] = []
    const seenGenres: Record<string, boolean> = {}
    for (const btn of $('#genrePick button[data-g]').toArray()) {
        const $btn = $(btn)
        const slug = String($btn.attr('data-g') ?? '').trim()
        // Exclude child elements (e.g. <small> counts) by taking direct text nodes only
        const ownText = $btn.contents().filter((_, node) => node.type === 'text').text()
        const label = cleanText(ownText)
        if (!slug || !label || seenGenres[slug]) continue
        seenGenres[slug] = true
        genres.push(App.createTag({ id: `genre:${slug}`, label }))
    }

    if (genres.length > 0) {
        sections.push(App.createTagSection({
            id: 'genres',
            label: 'Genres',
            tags: genres
        }))
    }

    sections.push(App.createTagSection({
        id: 'type',
        label: 'Type',
        tags: [
            App.createTag({ id: 'type:manga', label: 'Manga' }),
            App.createTag({ id: 'type:manhwa', label: 'Manhwa' }),
            App.createTag({ id: 'type:manhua', label: 'Manhua' })
        ]
    }))

    sections.push(App.createTagSection({
        id: 'status',
        label: 'Status',
        tags: [
            App.createTag({ id: 'status:ongoing', label: 'Ongoing' }),
            App.createTag({ id: 'status:completed', label: 'Completed' }),
            App.createTag({ id: 'status:hiatus', label: 'Hiatus' })
        ]
    }))

    sections.push(App.createTagSection({
        id: 'order',
        label: 'Sort By',
        tags: [
            App.createTag({ id: 'order:latest', label: 'Latest Update' }),
            App.createTag({ id: 'order:trending', label: 'Trending' }),
            App.createTag({ id: 'order:new', label: 'New Comics' }),
            App.createTag({ id: 'order:rating', label: 'Rating' }),
            App.createTag({ id: 'order:views', label: 'Most Viewed' }),
            App.createTag({ id: 'order:alphabet', label: 'A-Z' })
        ]
    }))

    return sections
}
