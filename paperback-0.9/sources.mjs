export const sources = {
    AinzScan: {
        sort: true
    },
    ApKomik: {
        many: ['genres'],
        sort: true
    },
    BacaKomik: {
        many: ['genres'],
        sort: true
    },
    Comick: {
        many: ['genres', 'format', 'type'],
        language: 'multi',
        extraImports: [
            "import { ComickSettingsForm } from '../../runtime/comick-settings'",
            "import { DEFAULT_DOMAIN, DEFAULT_LANGUAGE, DOMAINS, LANGUAGES } from '../../../src/Comick/ComickHelper'"
        ],
        settings: '() => new ComickSettingsForm({ languages: LANGUAGES, domains: DOMAINS, defaultLanguage: DEFAULT_LANGUAGE, defaultDomain: DEFAULT_DOMAIN })'
    },
    DoujinDesu: {},
    Ikiru: {
        many: ['genres'],
        exclude: ['genres']
    },
    Kanzenin: {
        many: ['genres'],
        sort: true
    },
    Kiryuu: {
        many: ['genres', 'type', 'status']
    },
    KomikIndoTop: {
        many: ['genres'],
        sort: true
    },
    KomikStation: {
        many: ['genres'],
        sort: true
    },
    KomikTap: {
        many: ['genres'],
        sort: true
    },
    Komiku: {
        many: ['genres'],
        sort: true
    },
    KomikuAsia: {
        many: ['genres']
    },
    LumosKomik: {
        many: ['genres']
    },
    MGKomik: {
        many: ['genres', 'type'],
        sort: true
    },
    Mangasusu: {
        many: ['genres'],
        sort: true
    },
    Manhwalist: {
        many: ['genres'],
        sort: true
    },
    Shinigami: {
        many: ['genres', 'format']
    },
    Voratoon: {
        many: ['genres']
    },
    WestManga: {
        many: ['genres']
    }
}
