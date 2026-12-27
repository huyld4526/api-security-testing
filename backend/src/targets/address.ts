import { lookup } from 'node:dns/promises'
import { BlockList, isIP } from 'node:net'

export class AddressError extends Error {}
export type Target = { url: URL; pin: { address: string; family: 4 | 6 } }

function blocks(...entries: [string, number][]) {
  const list = new BlockList()
  for (const [network, prefix] of entries) list.addSubnet(network, prefix, network.includes(':') ? 'ipv6' : 'ipv4')
  return list
}
// Never a target: cloud metadata, link-local, multicast and reserved ranges.
const forbidden = blocks(['0.0.0.0', 8], ['169.254.0.0', 16], ['100.100.100.200', 32], ['224.0.0.0', 4], ['240.0.0.0', 4],
  ['::', 128], ['fe80::', 10], ['ff00::', 8], ['fd00:ec2::254', 128])
const internal = blocks(['127.0.0.0', 8], ['10.0.0.0', 8], ['172.16.0.0', 12], ['192.168.0.0', 16], ['100.64.0.0', 10], ['::1', 128], ['fc00::', 7])

export function readAddress(base: string) {
  const url = URL.parse(base)
  if (!url || !['http:', 'https:'].includes(url.protocol)) throw new AddressError('Enter an address that starts with https:// or http://.')
  if (url.username || url.password || url.search || url.hash) throw new AddressError('The address must not contain a password, a query or a #.')
  if (!/^(?:\/[A-Za-z0-9._~-]*)*$/.test(url.pathname)) throw new AddressError('The path of the address has characters that are not supported.')
  return url
}

// Resolves the name once. The runner connects to exactly this address, so a changed DNS
// record cannot send the test accounts somewhere else after the approval.
export async function resolveTarget(base: string, env = process.env): Promise<Target> {
  const url = readAddress(base)
  const host = url.hostname.replace(/^\[|\]$/g, '')
  const found = isIP(host) ? [{ address: host, family: isIP(host) }] : await lookup(host, { all: true }).catch(() => [])
  if (!found.length) throw new AddressError(`The name ${host} was not found.`)
  const addresses = found.map(({ address, family }) => {
    const plain = address.replace(/^::ffff:(?=\d+\.)/i, '')
    return { address: plain, family: (plain.includes(':') ? family : 4) as 4 | 6 }
  })
  const type = (family: number) => family === 6 ? 'ipv6' : 'ipv4'
  if (addresses.some(item => forbidden.check(item.address, type(item.family)))) throw new AddressError('This address is reserved and cannot be tested.')
  if (!addresses.every(item => internal.check(item.address, type(item.family)))) {
    const permitted = (env.N52_ALLOWED_HOSTS ?? '').split(',').map(name => name.trim().toLowerCase()).filter(Boolean)
    if (!permitted.includes(host.toLowerCase())) throw new AddressError(`${host} is on the Internet. Add it to N52_ALLOWED_HOSTS in .env once its owner has agreed.`)
    if (url.protocol !== 'https:') throw new AddressError('An API on the Internet must use https://.')
  }
  return { url, pin: addresses[0] }
}
