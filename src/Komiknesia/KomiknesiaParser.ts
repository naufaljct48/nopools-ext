import * as cheerio from 'cheerio'
import { decode as decodeHTMLEntity } from 'html-entities'
import { Chapter, ChapterDetails, PartialSourceManga, SourceManga, Tag, TagSection } from '@paperback/types'
import { normalizeUrl, parseIndonesianDate, parseStatus, stripHtml } from './KomiknesiaHelper'

const NON_COMIC_SLUGS = new Set([
    'jadwal', 'manhwa', 'manhua', 'manga', 'tema',
    'tamat', 'ongoing', 'populer', 'genre', 'abjad', 'page'
])

const extractComicSlug = (href: string): string => {
    const match = href.match(/\/komik\/([^/?#]+)/)
    const slug = (match?.[1] ?? '').trim()
    if (!slug || NON_COMIC_SLUGS.has(slug.toLowerCase()) || slug.toLowerCase().includes('honeypot')) {
        return ''
    }
    return slug
}

const formatChapterLabel = (raw: string): string => {
    const cleaned = decodeHTMLEntity(raw).replace(/\s+/g, ' ').trim()
    if (!cleaned) return ''
    return cleaned.replace(/^Chapter\s+/i, 'Ch. ')
}

const buildSubtitle = (chapterText: string, scoreText: string): string => {
    const parts: string[] = []
    if (chapterText) parts.push(chapterText)
    const score = scoreText.match(/\d+(?:\.\d+)?/)?.[0] ?? ''
    if (score) parts.push(`★ ${score}`)
    return parts.join(' · ')
}

export const parseCardList = ($: cheerio.CheerioAPI, root?: cheerio.Cheerio<any>): PartialSourceManga[] => {
    const results: PartialSourceManga[] = []
    const seen = new Set<string>()
    const cards = root ? root.find('article.kn-card.k-komik') : $('article.kn-card.k-komik')

    cards.each((_, el) => {
        const card = $(el)
        if (card.attr('hidden') !== undefined) return

        const rawSlug = card.attr('data-kn-slug')?.trim() ?? ''
        const href = card.find('h3.kn-card-title a, a.kn-cover').first().attr('href') ?? ''
        const mangaId = (rawSlug && !rawSlug.toLowerCase().includes('honeypot'))
            ? rawSlug
            : extractComicSlug(href)
        if (!mangaId || seen.has(mangaId)) return

        const imgEl = card.find('a.kn-cover img, img').first()
        const image = normalizeUrl(imgEl.attr('src') ?? imgEl.attr('data-src') ?? '')
        const title = decodeHTMLEntity(
            card.find('h3.kn-card-title a, h3 a').first().text() ||
            imgEl.attr('alt') ||
            mangaId
        ).replace(/\s+/g, ' ').trim()

        let chapterLabel = formatChapterLabel(card.find('a.kn-ch b').first().text())
        if (!chapterLabel) {
            const latest = card.attr('data-kn-latest')?.trim() ?? ''
            if (latest) chapterLabel = `Ch. ${latest}`
        }
        const scoreText = card.find('.kn-score').first().text().trim()
        const subtitle = buildSubtitle(chapterLabel, scoreText)

        seen.add(mangaId)
        results.push(App.createPartialSourceManga({
            mangaId,
            image,
            title,
            subtitle
        }))
    })

    return results
}

export const parseUpdateRows = ($: cheerio.CheerioAPI, root: cheerio.Cheerio<any>): PartialSourceManga[] => {
    const results: PartialSourceManga[] = []
    const seen = new Set<string>()

    root.find('li.kn-row.k-komik').each((_, el) => {
        const row = $(el)
        if (row.attr('hidden') !== undefined) return

        const rawSlug = row.attr('data-kn-slug')?.trim() ?? ''
        const href = row.find('h3 a, a.kn-row-cover').first().attr('href') ?? ''
        const mangaId = (rawSlug && !rawSlug.toLowerCase().includes('honeypot'))
            ? rawSlug
            : extractComicSlug(href)
        if (!mangaId || seen.has(mangaId)) return

        const imgEl = row.find('a.kn-row-cover img, img').first()
        const image = normalizeUrl(imgEl.attr('src') ?? imgEl.attr('data-src') ?? '')
        const title = decodeHTMLEntity(
            row.find('h3 a').first().text() ||
            imgEl.attr('alt') ||
            mangaId
        ).replace(/\s+/g, ' ').trim()

        let chapterLabel = formatChapterLabel(row.find('a.kn-row-ch b').first().text())
        if (!chapterLabel) {
            const latest = row.attr('data-kn-latest')?.trim() ?? ''
            if (latest) chapterLabel = `Ch. ${latest}`
        }

        seen.add(mangaId)
        results.push(App.createPartialSourceManga({
            mangaId,
            image,
            title,
            subtitle: chapterLabel
        }))
    })

    return results
}

export interface HomeSectionsData {
    trending: PartialSourceManga[]
    latest: PartialSourceManga[]
    ongoing: PartialSourceManga[]
    completed: PartialSourceManga[]
}

export const parseHomeSections = ($: cheerio.CheerioAPI): HomeSectionsData => {
    const trendingSec = $('h2#h-trend').closest('section')
    const latestSec = $('section.kn-updates')
    const ongoingSec = $('h2#h-ongoing').closest('section')
    const completedSec = $('section.kn-maraton')

    return {
        trending: parseCardList($, trendingSec),
        latest: parseUpdateRows($, latestSec),
        ongoing: parseCardList($, ongoingSec),
        completed: parseCardList($, completedSec)
    }
}

export const hasNextPage = ($: cheerio.CheerioAPI): boolean => {
    return $('nav.pagination a.next, nav.pagination a[rel="next"]').length > 0
}

export const parseMangaDetails = ($: cheerio.CheerioAPI, mangaId: string): SourceManga => {
    const mainTitle = decodeHTMLEntity($('section.kn-dhead h1, main h1').first().text())
        .replace(/\s+/g, ' ')
        .trim()

    const infoMap: Record<string, string> = {}
    $('dl.kn-info > div').each((_, el) => {
        const key = $(el).find('dt').first().text().replace(/\s+/g, ' ').trim().toLowerCase()
        const val = decodeHTMLEntity($(el).find('dd').first().text()).replace(/\s+/g, ' ').trim()
        if (key && val) infoMap[key] = val
    })

    const titles: string[] = []
    if (mainTitle) titles.push(mainTitle)

    const altRaw = infoMap['judul lain'] || infoMap['alternatif'] || infoMap['alternative'] || $('section.kn-dhead .kn-dalt').first().text().trim()
    if (altRaw) {
        for (const part of altRaw.split(/[,;/|]/)) {
            const cleaned = decodeHTMLEntity(part).replace(/\s+/g, ' ').trim()
            if (cleaned && !titles.includes(cleaned)) titles.push(cleaned)
        }
    }
    if (titles.length === 0) titles.push(mangaId)

    const coverEl = $('section.kn-dhead .kn-dcover img').first()
    const image = normalizeUrl(coverEl.attr('src') ?? coverEl.attr('data-src') ?? '')

    const statusText = infoMap['status'] || $('section.kn-dhead ul.kn-facts li').first().text().trim()
    const author = infoMap['pengarang'] || infoMap['penulis'] || infoMap['author'] || 'Unknown'
    const artist = infoMap['ilustrator'] || infoMap['artis'] || infoMap['artist'] || author

    const genreTags: Tag[] = []
    const seenGenres = new Set<string>()
    $('section.kn-dhead .kn-dgenres a[href*="/komik/genre/"]').each((_, el) => {
        const href = $(el).attr('href') ?? ''
        const slug = (href.match(/\/komik\/genre\/([^/?#]+)/)?.[1] ?? '').trim()
        const label = decodeHTMLEntity($(el).text()).replace(/\s+/g, ' ').trim()
        if (slug && label && !seenGenres.has(slug)) {
            seenGenres.add(slug)
            genreTags.push(App.createTag({
                id: `genre:${slug}`,
                label
            }))
        }
    })

    const paragraphs: string[] = []
    $('section.kn-syn .synopsis-body p').each((_, el) => {
        const text = stripHtml($(el).html() ?? '')
        if (text) paragraphs.push(text)
    })
    let desc = paragraphs.join('\n\n')
    if (!desc) {
        desc = stripHtml($('section.kn-syn .synopsis-body').html() ?? '')
    }
    if (!desc) {
        desc = stripHtml($('meta[name="description"]').attr('content') ?? '')
    }

    const scoreRaw = $('section.kn-dhead .kn-dscore').first().text().match(/\d+(?:\.\d+)?/)?.[0] ?? ''
    const rating = scoreRaw ? parseFloat(scoreRaw) : undefined

    return App.createSourceManga({
        id: mangaId,
        mangaInfo: App.createMangaInfo({
            titles,
            image,
            status: parseStatus(statusText),
            author,
            artist,
            desc,
            rating: rating !== undefined && !isNaN(rating) ? rating : undefined,
            tags: genreTags.length > 0
                ? [
                    App.createTagSection({
                        id: 'genres',
                        label: 'Genres',
                        tags: genreTags
                    })
                ]
                : []
        })
    })
}

export const parseChapterList = ($: cheerio.CheerioAPI): Chapter[] => {
    const result: Chapter[] = []
    const seen = new Set<string>()
    let sortingIndex = 0

    $('section#chapter a.ep').each((_, el) => {
        const anchor = $(el)
        const href = anchor.attr('href') ?? ''
        const dataKey = anchor.attr('data-key')?.trim() ?? ''
        const hrefMatch = href.match(/\/komik\/[^/?#]+\/([^/?#]+)\/?$/)
        // getChapterDetails rebuilds the URL from this id, so the href segment wins over data-key
        const chapterId = (hrefMatch?.[1]?.trim() ?? '') || dataKey
        if (!chapterId || seen.has(chapterId)) return
        seen.add(chapterId)

        const dataNum = anchor.attr('data-num')?.trim() ?? ''
        let chapNum = parseFloat(dataNum)
        if (isNaN(chapNum)) {
            const numMatch = chapterId.match(/(\d+(?:\.\d+)?)/)
            chapNum = numMatch?.[1] ? parseFloat(numMatch[1]) : 0
        }

        const name = decodeHTMLEntity(
            anchor.find('b').first().text() ||
            anchor.attr('title') ||
            `Chapter ${chapNum}`
        ).replace(/\s+/g, ' ').trim()

        const dateText = anchor.find('small').first().text().trim()
        const time = parseIndonesianDate(dateText)

        result.push(App.createChapter({
            id: chapterId,
            chapNum,
            name,
            time,
            langCode: '🇮🇩',
            sortingIndex: sortingIndex--
        }))
    })

    return result
}

const AD_IMAGE_PATTERN = /(\/ads?\/|banner|iklan|promo|sponsor|loading|spinner|placeholder|logo[-_])/i

export const parseChapterDetails = ($: cheerio.CheerioAPI, mangaId: string, chapterId: string): ChapterDetails => {
    const pages: string[] = []
    const seen = new Set<string>()

    $('article.reader .pages img, .pages img').each((_, el) => {
        const img = $(el)
        const rawUrl = (img.attr('data-src') || img.attr('src') || '').trim()
        if (!rawUrl || rawUrl.startsWith('data:')) return
        if (AD_IMAGE_PATTERN.test(rawUrl)) return

        const fullUrl = normalizeUrl(rawUrl)
        if (fullUrl && !seen.has(fullUrl)) {
            seen.add(fullUrl)
            pages.push(fullUrl)
        }
    })

    return App.createChapterDetails({
        id: chapterId,
        mangaId,
        pages
    })
}

export const parseSearchTags = ($: cheerio.CheerioAPI): TagSection[] => {
    const tagSections: TagSection[] = []

    const parseFilterSection = (fsec: string, inputName: string, prefix: string): Tag[] => {
        const tags: Tag[] = []
        const seen = new Set<string>()
        $(`form.filter-form section[data-fsec="${fsec}"] label.fopt`).each((_, el) => {
            const labelEl = $(el)
            const value = labelEl.find(`input[name="${inputName}"]`).first().attr('value')?.trim() ?? ''
            const name = decodeHTMLEntity(labelEl.find('.fopt-name').first().text()).replace(/\s+/g, ' ').trim()
            if (!value || !name || seen.has(value)) return
            seen.add(value)
            tags.push(App.createTag({
                id: `${prefix}:${value}`,
                label: name
            }))
        })
        return tags
    }

    const genres = parseFilterSection('genre', 'genre', 'genre')
    if (genres.length > 0) {
        tagSections.push(App.createTagSection({
            id: 'genres',
            label: 'Genres',
            tags: genres
        }))
    }

    const formats = parseFilterSection('format', 'format', 'format')
    if (formats.length > 0) {
        tagSections.push(App.createTagSection({
            id: 'format',
            label: 'Type',
            tags: formats
        }))
    }

    const statuses = parseFilterSection('status', 'status', 'status')
    if (statuses.length > 0) {
        tagSections.push(App.createTagSection({
            id: 'status',
            label: 'Status',
            tags: statuses
        }))
    }

    const sorts = parseFilterSection('sort', 'sort', 'sort')
    if (sorts.length > 0) {
        tagSections.push(App.createTagSection({
            id: 'sort',
            label: 'Sort By',
            tags: sorts
        }))
    }

    return tagSections
}
