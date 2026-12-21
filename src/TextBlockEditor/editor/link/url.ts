export const maxLinkLength = 1000
const invalidAddress = 'Введите корректный адрес с http:// или https://.'

export function linkAddressError(input: string): string | undefined {
  const address = input.trim()
  if (!address) return 'Введите адрес ссылки.'
  if (address.length > maxLinkLength) return `Адрес ссылки не должен превышать ${maxLinkLength} символов.`
  const containsControl = Array.from(address).some(character => character < ' ' || character === '\x7f')
  if (!/^https?:\/\/[^/\\]/i.test(address) || /[\s\\]/u.test(address) || containsControl) return invalidAddress
  try {
    if (!new URL(address).hostname) return invalidAddress
  } catch {
    return invalidAddress
  }
  return undefined
}

export function openableHref(input: string): string | undefined {
  return linkAddressError(input) === undefined ? input.trim() : undefined
}
