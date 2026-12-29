import {
    BadgeColor,
    ContentRating,
    SourceInfo,
    SourceIntents
} from '@paperback/types'
import {
    BasicAcceptedElems,
    Cheerio,
    CheerioAPI
} from 'cheerio'
import { AnyNode, Element } from 'domhandler'

import {
    getExportVersion,
    MangaStream
} from '../MangaStream'
import { createHomeSection } from '../MangaStreamHelper'
import { MangaStreamParser } from '../MangaStreamParser'

const DOMAIN = 'https://komikstation.org'

export const KomikStationInfo: SourceInfo = {
    version: getExportVersion('0.0.1'),
    name: 'KomikStation',
    description: 'Baca manga, manhwa, dan manhua bahasa Indonesia dari KomikStation.',
    author: 'NaufalJCT48',
    authorWebsite: 'http://github.com/NaufalJCT48',
    icon: 'icon.png',
    contentRating: ContentRating.MATURE,
    websiteBaseURL: DOMAIN,
    intents: SourceIntents.MANGA_CHAPTERS | SourceIntents.HOMEPAGE_SECTIONS | SourceIntents.CLOUDFLARE_BYPASS_REQUIRED | SourceIntents.SETTINGS_UI,
    sourceTags: [
        {
            text: 'Indonesia',
            type: BadgeColor.GREY
        }
    ]
}

// Cards render a flag <img> inside span.type before the cover, so skip those when picking the cover src
class KomikStationParser extends MangaStreamParser {
    override getImageSrc(imageObj: Cheerio<Element> | undefined): string {
        if (!imageObj || imageObj.length === 0) return ''

        for (let i = 0; i < imageObj.length; i++) {
            const img = imageObj.eq(i)
            if (img.closest('span.type').length > 0) continue

            const src = super.getImageSrc(img)
            if (src && !src.startsWith('data:') && !src.includes('/flags/')) {
                return src
            }
        }

        return super.getImageSrc(imageObj)
    }
}

export class KomikStation extends MangaStream {

    baseUrl: string = DOMAIN

    override usePostIds = false

    override searchTitleParam = 'title'
    override searchPagePath = false

    override manga_selector_AlternativeTitles = 'Judul Alternatif'
    override manga_selector_author = 'Penulis'
    override manga_selector_artist = 'Ilustrator'
    override manga_StatusTypes = {
        ONGOING: 'Berjalan',
        COMPLETED: 'Tamat'
    }

    override dateMonths = {
        january: 'januari',
        february: 'februari',
        march: 'maret',
        april: 'april',
        may: 'mei',
        june: 'juni',
        july: 'juli',
        august: 'agustus',
        september: 'september',
        october: 'oktober',
        november: 'november',
        december: 'desember'
    }

    override parser = new KomikStationParser()

    override configureSections(): void {
        this.homescreen_sections['popular_today'].enabled = false
        this.homescreen_sections['new_titles'].enabled = false
        this.homescreen_sections['top_alltime'].enabled = false
        this.homescreen_sections['top_monthly'].enabled = false
        this.homescreen_sections['top_weekly'].enabled = false

        this.homescreen_sections['project'].enabled = true
        this.homescreen_sections['project'].section = createHomeSection('project', 'Project Update', false)
        this.homescreen_sections['project'].selectorFunc = ($: CheerioAPI) => $('div.bsx', $('h3:contains(Proyek Komikstation)').first().parent().next())
        this.homescreen_sections['project'].titleSelectorFunc = ($: CheerioAPI, element: BasicAcceptedElems<AnyNode>) => $('a', element).first().attr('title')
        this.homescreen_sections['project'].subtitleSelectorFunc = ($: CheerioAPI, element: BasicAcceptedElems<AnyNode>) => $('.epxs', element).first().text().trim()

        this.homescreen_sections['latest_update'].selectorFunc = ($: CheerioAPI) => $('div.uta', $('h3:contains(Rilisan Terbaru)').first().parent().next())
        this.homescreen_sections['latest_update'].titleSelectorFunc = ($: CheerioAPI, element: BasicAcceptedElems<AnyNode>) => $('a', element).first().attr('title')
        this.homescreen_sections['latest_update'].subtitleSelectorFunc = ($: CheerioAPI, element: BasicAcceptedElems<AnyNode>) => $('div.luf li > a', element).first().text().trim()
        this.homescreen_sections['latest_update'].getViewMoreItemsFunc = (page: string) => `manga/?page=${page}&order=update`
    }
}
