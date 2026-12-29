const INVALID_ID_CHAR = /[^A-Za-z0-9._\-@()[\]%?#+=\/&:]/g
const ENCODED_ID_UNIT = /\(u([0-9a-fA-F]{4})\)/g

export function encodeId(id: string): string {
    return id.replace(INVALID_ID_CHAR, (char) => {
        const hex = char.charCodeAt(0).toString(16).padStart(4, '0')
        return `(u${hex})`
    })
}

export function decodeId(id: string): string {
    return id.replace(ENCODED_ID_UNIT, (_, hex: string) => {
        return String.fromCharCode(parseInt(hex, 16))
    })
}
