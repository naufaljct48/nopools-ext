// base: the 0.8 version that became 1.0.0 here. Never change it for a published source; leave it out
// for a new source that starts at 1.0.0.
export const sources = {
    AinzScan: {
        base: '4.0.1',
        sort: true
    },
    ApKomik: {
        base: '3.1.5',
        many: ['genres'],
        sort: true
    },
    BacaKomik: {
        many: ['genres'],
        sort: true
    },
    Comick: {
        base: '1.0.2',
        many: ['genres', 'format', 'type'],
        language: 'multi',
        extraImports: [
            "import { ComickSettingsForm } from '../../runtime/comick-settings'",
            "import { DEFAULT_DOMAIN, DEFAULT_LANGUAGE, DOMAINS, LANGUAGES } from '../../../src/Comick/ComickHelper'"
        ],
        settings: '() => new ComickSettingsForm({ languages: LANGUAGES, domains: DOMAINS, defaultLanguage: DEFAULT_LANGUAGE, defaultDomain: DEFAULT_DOMAIN })'
    },
    DoujinDesu: {
        base: '6.0.5'
    },
    Ikiru: {
        base: '3.0.2',
        many: ['genres'],
        exclude: ['genres']
    },
    Kanzenin: {
        base: '3.2.7',
        many: ['genres'],
        sort: true
    },
    Kiryuu: {
        base: '2.2.14',
        many: ['genres', 'type', 'status']
    },
    KomikIndoTop: {
        base: '3.1.8',
        many: ['genres'],
        sort: true
    },
    KomikStation: {
        base: '3.1.5',
        many: ['genres'],
        sort: true
    },
    KomikTap: {
        base: '6.1.11',
        many: ['genres'],
        sort: true
    },
    Komiku: {
        base: '2.0.0',
        many: ['genres'],
        sort: true
    },
    KomikuAsia: {
        base: '5.0.1',
        many: ['genres']
    },
    LumosKomik: {
        base: '1.0.6',
        many: ['genres']
    },
    MGKomik: {
        many: ['genres', 'type'],
        sort: true
    },
    Mangasusu: {
        base: '3.1.15',
        many: ['genres'],
        sort: true
    },
    Manhwalist: {
        base: '3.1.6',
        many: ['genres'],
        sort: true
    },
    Shinigami: {
        base: '1.3.1',
        many: ['genres', 'format']
    },
    Voratoon: {
        base: '1.1.2',
        many: ['genres']
    },
    WestManga: {
        base: '1.2.1',
        many: ['genres']
    }
}
