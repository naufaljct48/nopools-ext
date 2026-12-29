import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { sources } from './sources.mjs'

const rootDir = path.dirname(fileURLToPath(import.meta.url))
const legacySrcDir = path.resolve(rootDir, '../src')
const outSrcDir = path.join(rootDir, 'src')

function quoteString(value) {
    return `'${String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`
}

function formatStringArray(values) {
    return `[${values.map(quoteString).join(', ')}]`
}

function buildMainOptions(opt) {
    const entries = []
    if (Array.isArray(opt.many) && opt.many.length > 0) {
        entries.push(`many: ${formatStringArray(opt.many)}`)
    }
    if (Array.isArray(opt.exclude) && opt.exclude.length > 0) {
        entries.push(`exclude: ${formatStringArray(opt.exclude)}`)
    }
    if (opt.sort) {
        entries.push('sort: true')
    }
    if (opt.language) {
        entries.push(`language: ${quoteString(opt.language)}`)
    }
    if (opt.settings) {
        entries.push(`settings: ${opt.settings}`)
    }
    if (entries.length === 0) return '{}'
    return `{\n    ${entries.join(',\n    ')}\n}`
}

function buildInfoOptions(opt) {
    const entries = []
    if (opt.base) {
        entries.push(`base: ${quoteString(opt.base)}`)
    }
    if (opt.language) {
        entries.push(`language: ${quoteString(opt.language)}`)
    }
    if (opt.settings) {
        entries.push('settings: true')
    }
    if (entries.length === 0) return '{}'
    return `{\n    ${entries.join(',\n    ')}\n}`
}

function renderMain(id, opt) {
    const lines = [
        "import * as cheerio from 'cheerio'",
        "import { createExtension } from '../../runtime/adapter'",
        ...(Array.isArray(opt.extraImports) ? opt.extraImports : []),
        `import { ${id} as Legacy, ${id}Info } from '../../../src/${id}/${id}'`,
        '',
        `export const ${id} = createExtension(() => new Legacy(cheerio), ${id}Info, ${buildMainOptions(opt)})`,
        ''
    ]
    return lines.join('\n')
}

function renderPbConfig(id, opt) {
    const lines = [
        "import { toExtensionInfo } from '../../runtime/info'",
        `import { ${id}Info } from '../../../src/${id}/${id}'`,
        '',
        `export default toExtensionInfo(${id}Info, ${buildInfoOptions(opt)})`,
        ''
    ]
    return lines.join('\n')
}

fs.rmSync(outSrcDir, { recursive: true, force: true })
fs.mkdirSync(outSrcDir, { recursive: true })

const entries = fs.readdirSync(legacySrcDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b))

let generatedCount = 0

for (const id of entries) {
    const legacyEntryFile = path.join(legacySrcDir, id, `${id}.ts`)
    if (!fs.existsSync(legacyEntryFile)) continue

    let opt = sources[id]
    if (opt === undefined) {
        console.log(`Note: ${id} not listed in sources.mjs; using defaults`)
        opt = {}
    }

    const sourceOutDir = path.join(outSrcDir, id)
    const staticOutDir = path.join(sourceOutDir, 'static')
    fs.mkdirSync(staticOutDir, { recursive: true })

    fs.writeFileSync(path.join(sourceOutDir, 'main.ts'), renderMain(id, opt), 'utf8')
    fs.writeFileSync(path.join(sourceOutDir, 'pbconfig.ts'), renderPbConfig(id, opt), 'utf8')

    const includesDir = path.join(legacySrcDir, id, 'includes')
    if (fs.existsSync(includesDir)) {
        fs.cpSync(includesDir, staticOutDir, { recursive: true })
    }

    generatedCount++
}

console.log(`Generated ${generatedCount} sources in src/`)
