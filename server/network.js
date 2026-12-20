// Detecção de IPv4 na rede local com priorização de adaptadores físicos.
import os from 'node:os'

// Adaptadores virtuais comuns no Windows/Linux (WSL, Hyper-V, Docker, VPNs etc.).
const VIRTUAL_RE = /(vethernet|wsl|hyper-v|hyperv|docker|vbox|virtualbox|vmware|vmnet|tailscale|zerotier|loopback|bluetooth|^tap|^tun|utun|npcap|wintun|wireguard|radmin|hamachi|virtual|pseudo|vpn|teredo|isatap|bridge|^br-|^veth|virbr)/i
const FRIENDLY_RE = /(wi-?fi|wireless|wlan|ethernet|eth\d|en\d|lan|local area|rede)/i

export function scoreAddress(interfaceName, address) {
  let score = 0
  if (VIRTUAL_RE.test(interfaceName)) score -= 50
  if (FRIENDLY_RE.test(interfaceName)) score += 10
  if (address.startsWith('192.168.')) score += 8
  else if (address.startsWith('10.')) score += 5
  else if (/^172\.(1[6-9]|2\d|3[01])\./.test(address)) score += 3
  else score -= 10
  return score
}

// Lista IPv4 não internos (sem 169.254.*), do mais provável ao menos provável para LAN.
export function getLanAddresses(interfaces = os.networkInterfaces()) {
  const found = []
  for (const [name, entries] of Object.entries(interfaces)) {
    for (const entry of entries ?? []) {
      const family = typeof entry.family === 'string' ? entry.family : entry.family === 4 ? 'IPv4' : 'IPv6'
      if (family !== 'IPv4' || entry.internal) continue
      const address = entry.address
      if (!address || address === '0.0.0.0' || address.startsWith('169.254.')) continue
      found.push({ address, interface: name, score: scoreAddress(name, address) })
    }
  }
  found.sort(
    (a, b) =>
      b.score - a.score ||
      a.interface.localeCompare(b.interface) ||
      a.address.localeCompare(b.address),
  )
  return found.map(({ address, interface: name, score }, index) => ({
    address,
    interface: name,
    preferred: index === 0,
    score,
  }))
}

// Lista para a UI: se existir adaptador físico, esconde virtuais (WSL, Docker, VPN etc.).
export function publicAddresses(interfaces) {
  const all = getLanAddresses(interfaces)
  const physical = all.filter((item) => !VIRTUAL_RE.test(item.interface))
  const chosen = physical.length ? physical : all
  return chosen.map(({ address, interface: name }, index) => ({
    address,
    interface: name,
    preferred: index === 0,
  }))
}
