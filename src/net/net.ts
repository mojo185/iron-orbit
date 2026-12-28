// Verbindingslaag. Alles wat het spel nodig heeft zit in Link, dus later kan hier een echte server achter
import { joinRoom, type Room } from 'trystero'
export type Link = {
  peers: () => string[]
  send: (m: unknown, to?: string) => void
  fast: (b: ArrayBuffer, to: string) => void
  onMsg: (m: unknown, from: string) => void
  onFast: (b: ArrayBuffer, from: string) => void
  onJoin: (id: string) => void
  onLeave: (id: string) => void
  rtt: (id: string) => Promise<number>
  close: () => void
}
/** Openbare doorgeefpunten waar twee toestellen elkaar vinden; het spelverkeer zelf gaat daarna rechtstreeks */
const RELAYS = ['relay.nostr.net', 'soloco.nl', 'nostr.data.haus', 'relay.angor.io', 'relay.fundstr.me', 'nostr.hifish.org'].map(
  h => 'wss://' + h
)
export function connect(code: string, onError: (e: string) => void): Link {
  const room: Room = joinRoom({ appId: 'iron-orbit-v1', relayConfig: { urls: RELAYS } }, 'pot-' + code)
  room.onError(e => {
    if (e.code === 'room-full') onError('het potje zit vol')
    else console.warn('verbinding', e.code, e.message)
  })
  const msg = room.makeAction('m'),
    fast = room.makeAction('f'),
    ch = new Map<string, RTCDataChannel>()
  const L: Link = {
    peers: () => Object.keys(room.getPeers()),
    onMsg: () => {},
    onFast: () => {},
    onJoin: () => {},
    onLeave: () => {},
    send: (m, to) => {
      void msg.send(m as never, to ? { target: to } : undefined).catch(() => {})
    },
    fast: (b, to) => {
      const c = ch.get(to)
      if (c?.readyState === 'open') {
        if (c.bufferedAmount < 24000)
          try {
            c.send(b)
          } catch {
            /* kanaal net dicht */
          }
      } else void fast.send(b as never, { target: to }).catch(() => {})
    },
    rtt: id => room.ping(id),
    close: () => {
      ch.forEach(c => c.close())
      void room.leave()
    }
  }
  msg.onMessage((m, c) => L.onMsg(m, c.peerId))
  fast.onMessage((d, c) => {
    const b = d as unknown as ArrayBuffer | Uint8Array
    L.onFast(b instanceof ArrayBuffer ? b : (b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer), c.peerId)
  })
  // extra kanaal zonder herhaling: een verloren pakket houdt nieuwere niet op. Lukt dat niet, dan gaat alles over het gewone kanaal
  room.onPeerJoin(({ peerId: id }) => {
    const pc = room.getPeers()[id]?.connection
    if (pc)
      try {
        const c = pc.createDataChannel('snel', { negotiated: true, id: 77, ordered: false, maxRetransmits: 0 })
        c.binaryType = 'arraybuffer'
        c.onmessage = e => L.onFast(e.data as ArrayBuffer, id)
        ch.set(id, c)
      } catch (e) {
        console.warn('snel kanaal', e)
      }
    L.onJoin(id)
  })
  room.onPeerLeave(({ peerId: id }) => {
    ch.delete(id)
    L.onLeave(id)
  })
  return L
}
export const newCode = () => {
  const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789',
    r = crypto.getRandomValues(new Uint8Array(5))
  return [...r].map(x => a[x % a.length]).join('')
}
