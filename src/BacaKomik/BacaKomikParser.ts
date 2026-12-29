import {
    Chapter,
    ChapterDetails,
    PartialSourceManga,
    SourceManga,
    Tag,
    TagSection
} from '@paperback/types'
import * as cheerio from 'cheerio'
import { Cheerio, CheerioAPI } from 'cheerio'
import { Element } from 'domhandler'
import { decode as decodeHTMLEntity } from 'html-entities'
import { normalizeUrl, parseIndonesianDate, parseStatus } from './BacaKomikHelper'

const cleanText = (raw: string): string => decodeHTMLEntity(String(raw ?? '')).replace(/\s+/g, ' ').trim()

const extractCoverUrl = ($img: Cheerio<Element>): string => {
    const candidates = [
        $img.attr('data-lazy-src'),
        $img.attr('data-src'),
        $img.attr('src')
    ]
    for (const candidate of candidates) {
        const cleaned = normalizeUrl(candidate ?? '', true)
        if (cleaned) return cleaned
    }
    return ''
}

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

const parseCards = ($: CheerioAPI, cards: Cheerio<Element>): PartialSourceManga[] => {
    const results: PartialSourceManga[] = []
    const seen: Record<string, boolean> = {}

    for (const card of cards.toArray()) {
        const $card = $(card)

        let slug = ''
        for (const a of $card.find('a[href]').toArray()) {
            const href = String($(a).attr('href') ?? '')
            const match = href.match(/\/komik\/([^/?#]+)/i)
            if (match && match[1]) {
                slug = match[1].trim()
                break
            }
        }

        const title = cleanText($card.find('.tt h4').first().text())
        if (!slug || !title || seen[slug]) continue
        seen[slug] = true

        // Home "Baca Komik Terbaru" wraps thumbnails in div.limietles instead of div.limit
        let image = ''
        const imgCandidates = $card.find('div.limit img, div.limietles img').toArray()
        for (const imgEl of imgCandidates) {
            image = extractCoverUrl($(imgEl))
            if (image) break
        }
        if (!image) {
            const fallbackImg = $card.find('img').first()
            if (fallbackImg.length > 0) image = extractCoverUrl(fallbackImg)
        }

        const chText = formatChapterSubtitle($card.find('.lsch a').first().text())
        const ratingText = formatRatingSubtitle($card.find('.rating i').first().text())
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

export const parseListPage = (html: string): { items: PartialSourceManga[], hasNextPage: boolean } => {
    const $ = cheerio.load(html || '')
    const items = parseCards($, $('div.animepost'))
    const hasNextPage = $('a.next.page-numbers').length > 0
    return { items, hasNextPage }
}

export const parseHomeWidgets = (html: string): {
    popularToday: PartialSourceManga[]
    latestUpdate: PartialSourceManga[]
} => {
    const $ = cheerio.load(html || '')
    let popularToday: PartialSourceManga[] = []
    let latestUpdate: PartialSourceManga[] = []

    for (const heading of $('.widget-title').toArray()) {
        const $heading = $(heading)
        const title = cleanText($heading.text()).toLowerCase()
        const $body = $heading.next('.widget-body')
        if ($body.length === 0) continue

        if (title.includes('terpopuler hari ini') && popularToday.length === 0) {
            popularToday = parseCards($, $body.find('div.animepost'))
        } else if (title.includes('komik terbaru') && latestUpdate.length === 0) {
            latestUpdate = parseCards($, $body.find('div.animepost'))
        }
    }

    return { popularToday, latestUpdate }
}

export const parseMangaDetails = (html: string, mangaId: string): SourceManga => {
    const $ = cheerio.load(html || '')

    const titles: string[] = []
    const mainTitle = cleanText($('h1.entry-title').first().text()).replace(/^Komik\s+/i, '').trim()
    if (mainTitle) titles.push(mainTitle)

    const image = extractCoverUrl($('.thumb img').first())

    let statusRaw = ''
    let author = ''
    let artist = ''

    for (const span of $('.spe > span').toArray()) {
        const row = cleanText($(span).text())
        const colonIdx = row.indexOf(':')
        if (colonIdx === -1) continue
        const label = row.slice(0, colonIdx).trim().toLowerCase()
        const value = row.slice(colonIdx + 1).trim()
        if (!value || value === '-' || value.toLowerCase() === 'n/a') continue

        if (label === 'judul alternatif') {
            for (const alt of value.split(',')) {
                const trimmed = alt.trim()
                if (trimmed && !titles.includes(trimmed)) titles.push(trimmed)
            }
        } else if (label === 'status') {
            statusRaw = value
        } else if (label === 'author') {
            author = value
        } else if (label === 'artis' || label === 'artist') {
            artist = value
        }
    }

    if (titles.length === 0) titles.push(mangaId)

    const genreTags: Tag[] = []
    const seenGenres: Record<string, boolean> = {}
    for (const link of $('.genre-info a').toArray()) {
        const href = String($(link).attr('href') ?? '')
        const match = href.match(/\/genres\/([^/?#]+)/i)
        const slug = match && match[1] ? match[1].trim() : ''
        const label = cleanText($(link).text())
        if (!slug || !label || seenGenres[slug]) continue
        seenGenres[slug] = true
        genreTags.push(App.createTag({ id: `genre:${slug}`, label }))
    }

    const synParts: string[] = []
    const $descParagraphs = $('div.desc > .entry-content-single p')
    if ($descParagraphs.length > 0) {
        for (const p of $descParagraphs.toArray()) {
            const text = cleanText($(p).text())
            if (text) synParts.push(text)
        }
    } else {
        const fallback = cleanText($('div.desc > .entry-content-single').first().text())
        if (fallback) synParts.push(fallback)
    }

    let desc = synParts.join('\n\n').replace(/<[^>]+>/g, '').trim()
    const marker = 'bercerita tentang '
    const markerIdx = desc.toLowerCase().indexOf(marker)
    if (markerIdx !== -1) {
        desc = desc.slice(markerIdx + marker.length).trim()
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

    for (const item of $('#chapter_list li').toArray()) {
        const $item = $(item)
        const $link = $item.find('.lchx a').first()
        const href = String($link.attr('href') ?? '').trim()
        const segments = href.replace(/[?#].*$/, '').replace(/\/+$/, '').split('/').filter(Boolean)
        const id = segments[segments.length - 1] ?? ''
        if (!id || seen[id]) continue
        seen[id] = true

        const rawChap = cleanText($link.find('chapter').first().text())
        const parsedChap = rawChap !== '' ? Number(rawChap) : NaN
        const name = cleanText($link.text())
        let chapNum = isNaN(parsedChap) ? 0 : parsedChap
        if (isNaN(parsedChap)) {
            const m = (name || id).match(/(\d+(?:\.\d+)?)/)
            if (m && m[1]) chapNum = Number(m[1])
        }

        const rawDate = cleanText($item.find('.dt a').first().text()) || cleanText($item.find('.dt').first().text())
        const time = parseIndonesianDate(rawDate)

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

    for (const img of $('img[alt*="Chapter"]').toArray()) {
        const lazySrc = String($(img).attr('data-lazy-src') ?? '').trim()
        if (!lazySrc) continue
        const url = normalizeUrl(lazySrc, false)
        if (!url || seen[url]) continue
        seen[url] = true
        pages.push(url)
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

const ALLOWED_LONG_GENRES: Record<string, boolean> = {
    'slice-of-life': true,
    'boys-love': true,
    'post-apocalyptic': true
}

const JUNK_GENRE_SLUGS: Record<string, boolean> = {
    'actio': true,
    'action-adventure': true,
    'drama-romance': true,
    'romance-shoujo': true
}

const isValidGenre = (slug: string, label: string): boolean => {
    if (!slug || !label) return false
    if (/^\d+$/.test(slug)) return false
    if (slug.length < 3) return false
    if (JUNK_GENRE_SLUGS[slug.toLowerCase()]) return false
    if (label.includes('.')) return false
    const wordCount = label.split(/\s+/).filter(Boolean).length
    if (wordCount >= 3 && !ALLOWED_LONG_GENRES[slug.toLowerCase()]) return false
    return true
}

export const parseSearchTags = (html: string): TagSection[] => {
    const $ = cheerio.load(html || '')
    const sections: TagSection[] = []

    const genres: Tag[] = []
    const seenGenres: Record<string, boolean> = {}
    for (const input of $('form.filters input').toArray()) {
        const $input = $(input)
        if ($input.attr('name') !== 'genre[]') continue
        const slug = String($input.attr('value') ?? '').trim()
        const label = cleanText($input.closest('li').text())
        if (!isValidGenre(slug, label) || seenGenres[slug]) continue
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
            App.createTag({ id: 'type:Manga', label: 'Manga' }),
            App.createTag({ id: 'type:Manhwa', label: 'Manhwa' }),
            App.createTag({ id: 'type:Manhua', label: 'Manhua' })
        ]
    }))

    sections.push(App.createTagSection({
        id: 'status',
        label: 'Status',
        tags: [
            App.createTag({ id: 'status:Ongoing', label: 'Ongoing' }),
            App.createTag({ id: 'status:Completed', label: 'Completed' }),
            App.createTag({ id: 'status:Hiatus', label: 'Hiatus' })
        ]
    }))

    sections.push(App.createTagSection({
        id: 'order',
        label: 'Sort By',
        tags: [
            App.createTag({ id: 'order:update', label: 'Latest Update' }),
            App.createTag({ id: 'order:latest', label: 'Latest Added' }),
            App.createTag({ id: 'order:popular', label: 'Popular' }),
            App.createTag({ id: 'order:title', label: 'A-Z' })
        ]
    }))

    return sections
}
