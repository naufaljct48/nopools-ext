import {
    BadgeColor,
    ContentRating,
    SourceInfo,
    SourceIntents
} from '@paperback/types'
import {
    BasicAcceptedElems,
    CheerioAPI
} from 'cheerio'
import { AnyNode } from 'domhandler'

import {
    getExportVersion,
    MangaStream
} from '../MangaStream'

const DOMAIN = 'https://m1.manhwalist.my.id'

export const ManhwalistInfo: SourceInfo = {
    version: getExportVersion('0.0.2'),
    name: 'Manhwalist',
    description: 'Baca manga, manhwa, dan manhua bahasa Indonesia dari Manhwalist.',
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

export class Manhwalist extends MangaStream {

    baseUrl: string = DOMAIN

    override usePostIds = false
    override keepKnownPostIds = true

    // Themesia "mangareader" theme: default `manga` directory, `span.mgen` tag box and
    // English month names all match the base class, so only sections need wiring.
    override configureSections(): void {
        this.homescreen_sections['new_titles'].enabled = false
        this.homescreen_sections['top_alltime'].enabled = false
        this.homescreen_sections['top_monthly'].enabled = false
        this.homescreen_sections['top_weekly'].enabled = false

        this.homescreen_sections['project'].enabled = true
        this.homescreen_sections['project'].selectorFunc = ($: CheerioAPI) => $('div.bsx', $('h2:contains(Project Update)')?.parent()?.next())
        this.homescreen_sections['project'].titleSelectorFunc = ($: CheerioAPI, element: BasicAcceptedElems<AnyNode>) => $('a', element).first().attr('title')
        // Project Update cards keep the chapter label in div.bigor li > a, not div.epxs
        this.homescreen_sections['project'].subtitleSelectorFunc = ($: CheerioAPI, element: BasicAcceptedElems<AnyNode>) => $('li > a, div.epxs', $('span.eggchap, div.luf, div.bigor', element)).first().text().trim()

        this.homescreen_sections['latest_update'].selectorFunc = ($: CheerioAPI) => $('div.bsx', $('h2:contains(Latest Update)')?.parent()?.next())
        this.homescreen_sections['popular_today'].getViewMoreItemsFunc = (page: string) => `manga/?page=${page}&status=&type=&order=popular`
        this.homescreen_sections['latest_update'].getViewMoreItemsFunc = (page: string) => `manga/?page=${page}&status=&type=&order=update`
    }
}
