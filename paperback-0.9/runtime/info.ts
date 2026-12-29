import {
    ContentRating,
    SourceIntents,
    type ExtensionInfo,
    type SourceBadge,
    type SourceDeveloper
} from '@paperback/types'

export const REVISION = 1

export interface LegacySourceTag {
    readonly text: string
    readonly type: string
}

export interface LegacySourceInfo {
    readonly version: string
    readonly name: string
    readonly description: string
    readonly icon: string
    readonly author: string
    readonly authorWebsite?: string
    readonly contentRating: string
    readonly websiteBaseURL?: string
    readonly sourceTags?: LegacySourceTag[]
}

export interface ExtensionInfoOptions {
    language?: string
    settings?: boolean
}

const BADGE_COLORS: Record<string, { backgroundColor: string, textColor: string }> = {
    danger: { backgroundColor: '#991B1B', textColor: '#FFFFFF' },
    default: { backgroundColor: '#1E40AF', textColor: '#FFFFFF' },
    info: { backgroundColor: '#1F2937', textColor: '#FFFFFF' },
    success: { backgroundColor: '#15803D', textColor: '#FFFFFF' },
    warning: { backgroundColor: '#EAB308', textColor: '#000000' }
}

const DEFAULT_BADGE_COLORS = { backgroundColor: '#1E40AF', textColor: '#FFFFFF' }

export function mapContentRating(legacyRating: string): ContentRating {
    switch (legacyRating.toUpperCase()) {
        case 'ADULT':
            return ContentRating.ADULT
        case 'MATURE':
            return ContentRating.MATURE
        default:
            return ContentRating.EVERYONE
    }
}

function mapBadge(tag: LegacySourceTag): SourceBadge {
    const colors = BADGE_COLORS[tag.type] ?? DEFAULT_BADGE_COLORS
    return {
        label: tag.text,
        backgroundColor: colors.backgroundColor,
        textColor: colors.textColor
    }
}

export function toExtensionInfo(
    legacy: LegacySourceInfo,
    options: ExtensionInfoOptions = {}
): ExtensionInfo {
    const capabilities: SourceIntents[] = [
        SourceIntents.SEARCH_RESULT_PROVIDING,
        SourceIntents.CHAPTER_PROVIDING,
        SourceIntents.DISCOVER_SECTION_PROVIDING,
        SourceIntents.CLOUDFLARE_BYPASS_PROVIDING
    ]

    if (options.settings) {
        capabilities.push(SourceIntents.SETTINGS_FORM_PROVIDING)
    }

    const developer: SourceDeveloper = legacy.authorWebsite
        ? { name: legacy.author, github: legacy.authorWebsite }
        : { name: legacy.author }

    return {
        version: `${legacy.version}-rev.${REVISION}`,
        name: legacy.name,
        description: legacy.description,
        icon: legacy.icon,
        language: options.language ?? 'id',
        contentRating: mapContentRating(legacy.contentRating),
        capabilities,
        badges: (legacy.sourceTags ?? []).map(mapBadge),
        developers: [developer]
    }
}
