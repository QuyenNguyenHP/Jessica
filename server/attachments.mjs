import { constants } from 'node:fs'
import { open } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { basename, dirname, extname, join } from 'node:path'
import { pipeline } from 'node:stream/promises'

const outbox = '/home/pc/jessica-webui/outbox'
const imageFolders = new Set([
  '/home/pc/Downloads',
  '/home/pc/jessica-webui/saved-images',
])
const maxSize = 50_000_000
const lifetime = 60 * 60_000
const images = new Map([
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.png', 'image/png'],
  ['.webp', 'image/webp'],
  ['.gif', 'image/gif'],
])
const safeName = /^(?!\.)[\p{L}\p{N} _().-]{1,180}$/u

function openOutput(path) {
  return open(
    path,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  )
}
function fingerprint(stat) {
  return [stat.dev, stat.ino, stat.size, stat.mtimeMs, stat.ctimeMs].join(':')
}

export function createAttachments() {
  const downloads = new Map()
  return {
    async prepare(text, owner, enabled) {
      const files = []
      const seen = new Set()
      let skipped = false
      const kept = []
      for (const [id, entry] of downloads)
        if (entry.expires <= Date.now()) downloads.delete(id)
      for (const line of text.split('\n')) {
        const media = line.match(/^\s*MEDIA:\s*(.+?)\s*$/)
        if (!media) {
          kept.push(line)
          continue
        }
        const path = media[1].replace(/^"([^"]+)"$/, '$1')
        const name = basename(path)
        const folder = dirname(path)
        const type = images.get(extname(name).toLowerCase())
        const allowed = folder === outbox || (type && imageFolders.has(folder))
        if (seen.has(path)) continue
        seen.add(path)
        if (
          !enabled ||
          !safeName.test(name) ||
          !allowed ||
          path !== join(folder, name) ||
          files.length >= 8
        ) {
          skipped = true
          continue
        }
        try {
          const file = await openOutput(path)
          try {
            const stat = await file.stat()
            if (!stat.isFile() || stat.nlink !== 1 || stat.size > maxSize) {
              skipped = true
              continue
            }
            const id = randomUUID()
            downloads.set(id, {
              owner,
              path,
              name,
              type,
              fingerprint: fingerprint(stat),
              expires: Date.now() + lifetime,
            })
            files.push({
              name,
              url: '/api/jessica/attachments/' + id,
              image: Boolean(type),
            })
          } finally {
            await file.close()
          }
        } catch {
          skipped = true
        }
      }
      if (skipped)
        kept.push(
          'Một số tệp chưa gửi được. Tệp cần nhỏ hơn 50 MB và nằm trong thư mục đầu ra hoặc thư mục ảnh đã lưu của Jessica.',
        )
      return { message: kept.join('\n').trim(), files }
    },

    async download(id, owner, res, send) {
      const entry = downloads.get(id)
      if (!entry || entry.owner !== owner || entry.expires <= Date.now())
        return send(404, { error: 'Tệp đã hết hạn hoặc không tồn tại.' })
      let file
      try {
        file = await openOutput(entry.path)
        const stat = await file.stat()
        if (fingerprint(stat) !== entry.fingerprint)
          return send(404, {
            error: 'Tệp đã thay đổi. Hãy yêu cầu Jessica gửi lại.',
          })
        const encodedName = encodeURIComponent(entry.name).replace(
          /['()*]/g,
          (c) => '%' + c.charCodeAt(0).toString(16),
        )
        res.writeHead(200, {
          'content-type': entry.type || 'application/octet-stream',
          'content-length': stat.size,
          'content-disposition': `${entry.type ? 'inline' : 'attachment'}; filename*=UTF-8''${encodedName}`,
          'cache-control': 'private, no-store',
          'x-content-type-options': 'nosniff',
        })
        await pipeline(file.createReadStream(), res)
      } catch {
        if (!res.headersSent && !res.destroyed)
          send(404, { error: 'Không thể mở tệp.' })
      } finally {
        await file?.close()
      }
    },
  }
}
