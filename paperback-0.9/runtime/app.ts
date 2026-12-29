import {
    BasicRateLimiter,
    CloudflareError,
    CookieStorageInterceptor,
    PaperbackInterceptor,
    type Cookie,
    type Request,
    type Response
} from '@paperback/types'
import {
    convert08RequestTo09Request,
    convert09RequestTo08Request,
    type RawData as LegacyRawData,
    type Request as LegacyRequest,
    type RequestManager as LegacyRequestManagerContract,
    type Response as LegacyResponse,
    type SourceCookieStore as LegacySourceCookieStore,
    type SourceInterceptor as LegacySourceInterceptor
} from '@paperback/types/lib/compat/0.8/index.js'

export { convert08RequestTo09Request, convert09RequestTo08Request }

export interface RequestManagerConfig {
    interceptor?: LegacySourceInterceptor
    requestsPerSecond?: number
    requestTimeout?: number
}

export interface RecordedChallenge {
    readonly error: CloudflareError
    readonly at: number
}

function replaceHeader(
    headers: Record<string, string> | undefined,
    name: string,
    value: string
): Record<string, string> {
    const out: Record<string, string> = {}
    const target = name.toLowerCase()
    for (const [key, val] of Object.entries(headers ?? {})) {
        if (key.toLowerCase() !== target) {
            out[key] = val
        }
    }
    out[name] = value
    return out
}

function isCloudflareChallenge(response: Response, body: string): boolean {
    for (const [key, value] of Object.entries(response.headers ?? {})) {
        if (key.toLowerCase() === 'cf-mitigated' && String(value).toLowerCase().includes('challenge')) {
            return true
        }
    }

    if (response.status === 403 || response.status === 503) {
        if (
            body.includes('challenges.cloudflare.com') ||
            body.includes('cf_chl_opt') ||
            body.includes('<title>Just a moment')
        ) {
            return true
        }
    }

    return false
}

function normalizeCookie(cookie: Cookie): Cookie {
    const rawExpires = cookie.expires as Date | string | number | undefined
    let expires: Date | undefined
    if (rawExpires instanceof Date) {
        expires = Number.isNaN(rawExpires.getTime()) ? undefined : rawExpires
    } else if (typeof rawExpires === 'string' || typeof rawExpires === 'number') {
        const parsed = new Date(rawExpires)
        expires = Number.isNaN(parsed.getTime()) ? undefined : parsed
    }

    return {
        ...cookie,
        ...(expires ? { expires } : { expires: undefined })
    }
}

class LegacyMainInterceptor extends PaperbackInterceptor {
    private readonly legacyInterceptor?: LegacySourceInterceptor
    private readonly getCookieStorage: () => CookieStorageInterceptor

    constructor(
        legacyInterceptor: LegacySourceInterceptor | undefined,
        getCookieStorage: () => CookieStorageInterceptor
    ) {
        super('main')
        this.legacyInterceptor = legacyInterceptor
        this.getCookieStorage = getCookieStorage
    }

    override async interceptRequest(request: Request): Promise<Request> {
        let next = request
        if (this.legacyInterceptor) {
            const legacyRequest = convert09RequestTo08Request(request)
            const intercepted = await this.legacyInterceptor.interceptRequest(legacyRequest)
            next = convert08RequestTo09Request(intercepted)
        }

        let hasClearance = false
        try {
            const cookies = this.getCookieStorage().cookiesForUrl(next.url)
            hasClearance = cookies.some((cookie) => cookie.name === 'cf_clearance')
        } catch {
            hasClearance = false
        }

        if (hasClearance) {
            const ua = await Application.getDefaultUserAgent()
            next = {
                ...next,
                headers: replaceHeader(next.headers, 'user-agent', ua)
            }
        }

        return next
    }

    override async interceptResponse(
        _request: Request,
        _response: Response,
        data: ArrayBuffer
    ): Promise<ArrayBuffer> {
        return data
    }
}

export class LegacyRequestManager implements LegacyRequestManagerContract {
    readonly interceptor?: LegacySourceInterceptor
    readonly requestsPerSecond: number
    readonly requestTimeout: number
    readonly cookieStore: LegacySourceCookieStore

    bypassRequest?: () => Promise<Request>
    challenge?: RecordedChallenge

    private readonly mainInterceptor: LegacyMainInterceptor
    private readonly rateLimiter: BasicRateLimiter
    private cookieStorage?: CookieStorageInterceptor
    private registered = false

    constructor(info: RequestManagerConfig = {}) {
        this.interceptor = info.interceptor
        this.requestsPerSecond = info.requestsPerSecond ?? 2
        this.requestTimeout = info.requestTimeout ?? 30_000

        this.mainInterceptor = new LegacyMainInterceptor(
            info.interceptor,
            () => this.getCookieStorage()
        )
        this.rateLimiter = new BasicRateLimiter('rateLimit', {
            numberOfRequests: this.requestsPerSecond,
            bufferInterval: 1,
            ignoreImages: true
        })

        this.cookieStore = {
            getAllCookies: () => [...this.getCookieStorage().cookies],
            addCookie: (cookie: Cookie) => {
                this.getCookieStorage().setCookie(normalizeCookie(cookie))
            },
            removeCookie: (cookie: Cookie) => {
                this.getCookieStorage().deleteCookie(cookie)
            }
        }
    }

    private getCookieStorage(): CookieStorageInterceptor {
        if (!this.cookieStorage) {
            this.cookieStorage = new CookieStorageInterceptor({ storage: 'stateManager' })
        }
        return this.cookieStorage
    }

    register(): void {
        if (this.registered) return
        this.registered = true
        this.mainInterceptor.registerInterceptor()
        this.rateLimiter.registerInterceptor()
        this.getCookieStorage().registerInterceptor()
    }

    saveCookies(cookies: Cookie[]): void {
        const storage = this.getCookieStorage()
        for (const cookie of cookies) {
            storage.setCookie(normalizeCookie(cookie))
        }
    }

    async getDefaultUserAgent(): Promise<string> {
        return Application.getDefaultUserAgent()
    }

    async schedule(request: LegacyRequest, retries = 0): Promise<LegacyResponse> {
        const finalRequest = convert08RequestTo09Request(request)
        const maxRetries = Number.isFinite(retries) && retries > 0 ? Math.floor(retries) : 0

        let response: Response
        let buffer: ArrayBuffer

        for (let attempt = 0; ; attempt++) {
            try {
                const pair = await Application.scheduleRequest(finalRequest)
                response = pair[0]
                buffer = pair[1]
                break
            } catch (error) {
                if (error instanceof CloudflareError || attempt >= maxRetries) {
                    throw error
                }
            }
        }

        const body = Application.arrayBufferToUTF8String(buffer)
        if (isCloudflareChallenge(response, body)) {
            const resolutionRequest = this.bypassRequest
                ? await this.bypassRequest()
                : { url: finalRequest.url, method: 'GET' }
            const error = new CloudflareError(resolutionRequest)
            this.challenge = { error, at: Date.now() }
            throw error
        }

        return {
            request,
            status: response.status,
            headers: response.headers,
            data: body,
            get rawData(): LegacyRawData {
                return new Uint8Array(buffer) as unknown as LegacyRawData
            }
        }
    }
}

// The shim only sets globalThis.App. The official test runner gives the bundle a foreign globalThis,
// so bind the bare name too; inside the app this assigns the same object again.
// @ts-expect-error App is declared as a namespace
App = (globalThis as unknown as { App: unknown }).App

const appHost = App as unknown as {
    createRequestManager: (info: RequestManagerConfig) => LegacyRequestManager
}
appHost.createRequestManager = (info: RequestManagerConfig) => new LegacyRequestManager(info)
