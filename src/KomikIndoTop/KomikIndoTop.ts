import {
    BadgeColor,
    ContentRating,
    HomeSection,
    SourceInfo,
    SourceIntents
} from '@paperback/types'
import * as cheerio from 'cheerio'
import { AnyNode } from 'domhandler'


import {
    getExportVersion,
    MangaStream
} from '../MangaStream'

const DOMAIN = 'https://komikindo.blog'

export const KomikIndoTopInfo: SourceInfo = {
    version: getExportVersion('0.0.4'),
    name: 'KomikIndoTop',
    description: 'Baca komik dewasa bahasa Indonesia dari KomikIndoTop. Khusus 18+.',
    author: 'NaufalJCT48',
    authorWebsite: 'http://github.com/NaufalJCT48',
    icon: 'icon.png',
    contentRating: ContentRating.ADULT,
    websiteBaseURL: DOMAIN,
    intents: SourceIntents.MANGA_CHAPTERS | SourceIntents.HOMEPAGE_SECTIONS | SourceIntents.CLOUDFLARE_BYPASS_REQUIRED | SourceIntents.SETTINGS_UI,
    sourceTags: [
        {
            text: 'Indonesia',
            type: BadgeColor.GREY
        },
        {
            text: '18+',
            type: BadgeColor.RED
        }
    ]
}

export class KomikIndoTop extends MangaStream {

    baseUrl: string = DOMAIN

    override usePostIds = false

    override manga_tag_selector_box = 'div.seriestugenre'

    override configureSections(): void {
        this.homescreen_sections['new_titles'].enabled = false
        this.homescreen_sections['top_alltime'].enabled = false
        this.homescreen_sections['top_monthly'].enabled = false
        this.homescreen_sections['top_weekly'].enabled = false
        this.homescreen_sections['project'].enabled = true
        this.homescreen_sections['project'].selectorFunc = ($: cheerio.CheerioAPI) => $('div.bs', 'div.listupd')
        this.homescreen_sections['project'].titleSelectorFunc = ($: cheerio.CheerioAPI, element: cheerio.BasicAcceptedElems<AnyNode>) => $('a', element).first().attr('title')
        this.homescreen_sections['project'].subtitleSelectorFunc = ($: cheerio.CheerioAPI, element: cheerio.BasicAcceptedElems<AnyNode>) => $('div.epxs', element).first().text().trim()
        this.homescreen_sections['latest_update'].selectorFunc = ($: cheerio.CheerioAPI) => $('div.bsx', $('h2:contains(Latest Update)')?.parent()?.next())
        this.homescreen_sections['latest_update'].subtitleSelectorFunc = ($: cheerio.CheerioAPI, element: cheerio.BasicAcceptedElems<AnyNode>) => $('span.fivchap', element).first().text().replace(/\s+/g, ' ').trim()
    }

    override async getHomePageSections(sectionCallback: (section: HomeSection) => void): Promise<void> {
        const homeRequest = App.createRequest({
            url: `${this.baseUrl}/`,
            method: 'GET'
        })
        const projectRequest = App.createRequest({
            url: `${this.baseUrl}/project/`,
            method: 'GET'
        })

        const enabledSections = Object.values(this.homescreen_sections)
            .filter(section => section.enabled)
            .sort((n1, n2) => n1.sortIndex - n2.sortIndex)

        for (const section of enabledSections) {
            sectionCallback(section.section)
        }

        const homeResponse = await this.requestManager.schedule(homeRequest, 1)
        this.checkResponseError(homeResponse)
        const $home = cheerio.load(homeResponse.data as string)

        const projectResponse = await this.requestManager.schedule(projectRequest, 1)
        this.checkResponseError(projectResponse)
        const $project = cheerio.load(projectResponse.data as string)

        for (const section of enabledSections) {
            const $ = section.section.id === 'project' ? $project : $home
            section.section.items = await this.parser.parseHomeSection($, section, this)
            sectionCallback(section.section)
        }
    }
}