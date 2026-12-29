import {
    AdvancedSearchForm,
    Section,
    SelectRow,
    TriStateSelectRow,
    closureSelector,
    type FormItemElement,
    type FormSectionElement,
    type Metadata,
    type SearchQuery,
    type SortingOption
} from '@paperback/types'
import type {
    SearchRequest as LegacySearchRequest,
    Tag as LegacyTag,
    TagSection as LegacyTagSection
} from '@paperback/types/lib/compat/0.8/index.js'
import { decodeId, encodeId } from './ids'

export interface FilterOptions {
    many?: string[]
    exclude?: string[]
}

export type TriStateValue = Record<string, 'included' | 'excluded'>
export type SearchFilterMetadata = Record<string, TriStateValue | string[]>

const SECTION_TITLES: Record<string, string> = {
    genres: 'Genre',
    status: 'Status',
    type: 'Tipe',
    sort: 'Urutan',
    format: 'Format',
    country: 'Negara'
}

export function sectionKey(label: string): string {
    const normalized = label.trim().toLowerCase()
    switch (normalized) {
        case 'genre':
        case 'genres':
            return 'genres'
        case 'status':
            return 'status'
        case 'type':
        case 'tipe':
        case 'jenis':
            return 'type'
        case 'order':
        case 'sort':
        case 'sort by':
        case 'urutan':
            return 'sort'
        case 'format':
        case 'formats':
            return 'format'
        case 'country':
        case 'origin':
            return 'country'
        default: {
            const slug = normalized.replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')
            return slug || 'other'
        }
    }
}

export function sectionTitle(key: string, legacyLabel: string): string {
    return SECTION_TITLES[key] ?? legacyLabel
}

interface NormalizedSection {
    readonly key: string
    readonly title: string
    readonly multi: boolean
    readonly allowExclusion: boolean
    readonly items: Array<{ id: string, title: string }>
}

function readInitialTriState(raw: unknown, allowExclusion: boolean): TriStateValue {
    const out: TriStateValue = {}
    if (Array.isArray(raw)) {
        for (const item of raw) {
            if (typeof item === 'string' && item.length > 0) {
                out[item] = 'included'
            }
        }
        return out
    }
    if (raw && typeof raw === 'object') {
        for (const [id, state] of Object.entries(raw)) {
            if (!id) continue
            if (state === 'included') {
                out[id] = 'included'
            } else if (state === 'excluded' && allowExclusion) {
                out[id] = 'excluded'
            }
        }
    }
    return out
}

function readInitialSelect(raw: unknown): string[] {
    if (Array.isArray(raw)) {
        const first = raw.find((item): item is string => typeof item === 'string' && item.length > 0)
        return first ? [first] : []
    }
    if (raw && typeof raw === 'object') {
        for (const [id, state] of Object.entries(raw)) {
            if (id && state === 'included') {
                return [id]
            }
        }
    }
    return []
}

export class FilterForm extends AdvancedSearchForm {
    private readonly sections: NormalizedSection[]
    private readonly values: Record<string, TriStateValue | string[]> = {}

    constructor(
        legacySections: LegacyTagSection[],
        initialMetadata: Metadata | undefined,
        options: FilterOptions = {}
    ) {
        super()

        const manySet = new Set(options.many ?? [])
        const excludeSet = new Set(options.exclude ?? [])
        const initialObj = initialMetadata && typeof initialMetadata === 'object' && !Array.isArray(initialMetadata)
            ? (initialMetadata as Record<string, unknown>)
            : {}

        const seenKeys = new Set<string>()
        const normalized: NormalizedSection[] = []

        for (const legacy of legacySections) {
            const key = sectionKey(legacy.label || legacy.id || '')
            if (key === 'sort' || seenKeys.has(key)) continue

            const seenItems = new Set<string>()
            const items: Array<{ id: string, title: string }> = []
            for (const tag of legacy.tags ?? []) {
                const rawId = String(tag?.id ?? '').trim()
                const label = String(tag?.label ?? '').trim()
                if (!rawId || rawId.endsWith(':') || !label) continue
                const id = encodeId(rawId)
                if (seenItems.has(id)) continue
                seenItems.add(id)
                items.push({ id, title: label })
            }

            if (items.length === 0) continue

            seenKeys.add(key)
            const multi = manySet.has(key)
            const allowExclusion = multi && excludeSet.has(key)
            normalized.push({
                key,
                title: sectionTitle(key, legacy.label || key),
                multi,
                allowExclusion,
                items
            })

            this.values[key] = multi
                ? readInitialTriState(initialObj[key], allowExclusion)
                : readInitialSelect(initialObj[key])
        }

        this.sections = normalized
    }

    override getSections(): FormSectionElement<unknown>[] {
        if (this.sections.length === 0) return []

        const rows: FormItemElement<unknown>[] = this.sections.map((section) => {
            if (section.multi) {
                const current = (this.values[section.key] as TriStateValue | undefined) ?? {}
                return TriStateSelectRow(section.key, {
                    title: section.title,
                    layout: 'flow',
                    items: section.items,
                    value: current,
                    allowExclusion: section.allowExclusion,
                    allowEmptySelection: true,
                    onValueChange: closureSelector(this, section.key, async (next: TriStateValue) => {
                        this.values[section.key] = next
                        this.reloadForm()
                    })
                })
            }

            const current = (this.values[section.key] as string[] | undefined) ?? []
            return SelectRow(section.key, {
                title: section.title,
                layout: 'flow',
                items: section.items,
                value: current,
                minItemCount: 0,
                maxItemCount: 1,
                onValueChange: closureSelector(this, section.key, async (next: string[]) => {
                    this.values[section.key] = next
                    this.reloadForm()
                })
            })
        })

        return [Section('filters', rows)]
    }

    override getSearchQueryMetadata(): Metadata {
        const out: SearchFilterMetadata = {}
        for (const section of this.sections) {
            const value = this.values[section.key]
            if (!value) continue
            if (Array.isArray(value)) {
                const cleaned = value.filter((item) => item.length > 0)
                if (cleaned.length > 0) {
                    out[section.key] = cleaned
                }
            } else {
                const cleaned: TriStateValue = {}
                for (const [id, state] of Object.entries(value)) {
                    if (id && (state === 'included' || state === 'excluded')) {
                        cleaned[id] = state
                    }
                }
                if (Object.keys(cleaned).length > 0) {
                    out[section.key] = cleaned
                }
            }
        }
        return out
    }
}

export function extractChosenTagIds(metadata: Metadata | undefined): string[] {
    const ids: string[] = []
    if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
        return ids
    }

    for (const value of Object.values(metadata)) {
        if (Array.isArray(value)) {
            for (const item of value) {
                if (typeof item === 'string' && item.length > 0) {
                    ids.push(decodeId(item))
                }
            }
        } else if (value && typeof value === 'object') {
            for (const [rawId, state] of Object.entries(value)) {
                if (rawId && state === 'included') {
                    ids.push(decodeId(rawId))
                }
            }
        }
    }

    return ids
}

export function toLegacyQuery(
    query: SearchQuery<Metadata>,
    sortingOption?: SortingOption
): LegacySearchRequest {
    const trimmedTitle = (query.title ?? '').trim()
    const includedTags: LegacyTag[] = []
    const excludedTags: LegacyTag[] = []

    const metadata = query.metadata
    if (metadata && typeof metadata === 'object' && !Array.isArray(metadata)) {
        for (const value of Object.values(metadata)) {
            if (Array.isArray(value)) {
                for (const item of value) {
                    if (typeof item === 'string' && item.length > 0) {
                        const id = decodeId(item)
                        includedTags.push({ id, label: id })
                    }
                }
            } else if (value && typeof value === 'object') {
                for (const [rawId, state] of Object.entries(value)) {
                    if (!rawId) continue
                    const id = decodeId(rawId)
                    if (state === 'included') {
                        includedTags.push({ id, label: id })
                    } else if (state === 'excluded') {
                        excludedTags.push({ id, label: id })
                    }
                }
            }
        }
    }

    if (sortingOption && sortingOption.id && sortingOption.id !== 'default') {
        const id = decodeId(sortingOption.id)
        includedTags.push({ id, label: sortingOption.label || id })
    }

    return {
        title: trimmedTitle.length > 0 ? trimmedTitle : undefined,
        includedTags,
        excludedTags,
        parameters: {}
    }
}
