import {
    ContentRating,
    SourceIntents,
    type ExtensionInfo,
    type SourceBadge,
    type SourceDeveloper
} from '@paperback/types'

// Raise by one when only the adapter changes, so every source updates
export const REVISION = 0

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
    base?: string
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

/**
 * This edition counts from 1.0.0 and then follows the 0.8 source: `base` is the 0.8 version that
 * became 1.0.0, so a patch there is a patch here. Starting low also keeps the app from offering
 * this file as an update to an installed 0.8 source with the same id.
 */
export function editionVersion(legacyVersion: string, base = '1.0.0'): string {
    const [major = 0, minor = 0, patch = 0] = legacyVersion.split('.').map(Number)
    const [baseMajor = 0, baseMinor = 0, basePatch = 0] = base.split('.').map(Number)

    let parts = [1, 0, patch - basePatch + REVISION]
    if (major !== baseMajor) {
        parts = [1 + major - baseMajor, minor, patch + REVISION]
    } else if (minor !== baseMinor) {
        parts = [1, minor - baseMinor, patch + REVISION]
    }

    if (parts.some((part) => !(part >= 0)) || (parts[0] ?? 0) < 1) {
        throw new Error(`0.8 version ${legacyVersion} is lower than its base ${base} in sources.mjs`)
    }
    return parts.join('.')
}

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
        version: editionVersion(legacy.version, options.base),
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
