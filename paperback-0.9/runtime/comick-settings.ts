import {
    Form,
    Section,
    SelectRow,
    closureSelector,
    type FormSectionElement
} from '@paperback/types'

export interface ComickSettingsConfig {
    languages: Record<string, string>
    domains: string[]
    defaultLanguage: string
    defaultDomain: string
}

export class ComickSettingsForm extends Form {
    private readonly config: ComickSettingsConfig

    constructor(config: ComickSettingsConfig) {
        super()
        this.config = config
    }

    private currentLanguage(): string {
        const stored = Application.getState('language')
        return typeof stored === 'string' && stored in this.config.languages
            ? stored
            : this.config.defaultLanguage
    }

    private currentDomain(): string {
        const stored = Application.getState('domain')
        return typeof stored === 'string' && this.config.domains.includes(stored)
            ? stored
            : this.config.defaultDomain
    }

    override getSections(): FormSectionElement<unknown>[] {
        const languageItems = Object.entries(this.config.languages).map(([id, title]) => ({
            id,
            title
        }))
        const domainItems = this.config.domains.map((domain) => ({
            id: domain,
            title: domain.replace(/^https?:\/\//, '')
        }))

        return [
            Section(
                {
                    id: 'language_section',
                    footer: 'Chapter hanya muncul dalam bahasa yang dipilih.'
                },
                [
                    SelectRow('language', {
                        title: 'Bahasa chapter',
                        layout: 'list',
                        items: languageItems,
                        value: [this.currentLanguage()],
                        minItemCount: 1,
                        maxItemCount: 1,
                        onValueChange: closureSelector(this, 'language', async (value: string[]) => {
                            const next = value[0] ?? this.config.defaultLanguage
                            Application.setState(next, 'language')
                            this.reloadForm()
                        })
                    })
                ]
            ),
            Section(
                {
                    id: 'domain_section',
                    footer: 'Kedua domain membuka situs yang sama. Ganti kalau salah satunya diblokir.'
                },
                [
                    SelectRow('domain', {
                        title: 'Domain',
                        layout: 'list',
                        items: domainItems,
                        value: [this.currentDomain()],
                        minItemCount: 1,
                        maxItemCount: 1,
                        onValueChange: closureSelector(this, 'domain', async (value: string[]) => {
                            const next = value[0] ?? this.config.defaultDomain
                            Application.setState(next, 'domain')
                            this.reloadForm()
                        })
                    })
                ]
            )
        ]
    }
}
