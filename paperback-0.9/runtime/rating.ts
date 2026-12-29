import { ContentRating } from '@paperback/types'

const ADULT_LABELS = new Set([
    'adult',
    'hentai',
    'smut',
    'doujinshi',
    'dewasa',
    '18+',
    'nsfw'
])

const MATURE_LABELS = new Set([
    'mature',
    'ecchi',
    'gore',
    'sexual violence',
    'borderline h',
    'boys love',
    'girls love',
    'yaoi',
    'yuri',
    'shounen ai',
    'shoujo ai'
])

export function ratingFor(labels: string[], sourceRating: ContentRating): ContentRating {
    if (sourceRating === ContentRating.ADULT) {
        return ContentRating.ADULT
    }

    let mature = false
    for (const raw of labels) {
        const label = raw.trim().toLowerCase()
        if (!label) continue
        if (ADULT_LABELS.has(label)) {
            return ContentRating.ADULT
        }
        if (MATURE_LABELS.has(label)) {
            mature = true
        }
    }

    return mature ? ContentRating.MATURE : ContentRating.EVERYONE
}
