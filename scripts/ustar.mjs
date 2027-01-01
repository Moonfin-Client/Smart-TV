// A gzipped ustar archive written here rather than by tar(1), whose flags for owner and metadata
// differ between GNU tar and bsdtar. Every entry is a regular file owned by root; there are no
// directory entries and no extended headers.
import { gzipSync } from 'node:zlib'

const BLOCK = 512

// ustar holds a path as a name of up to 100 bytes and a prefix of up to 155, split at a slash.
const splitPath = (path) => {
  if (Buffer.byteLength(path) <= 100) return { name: path, prefix: '' }
  for (let i = path.indexOf('/'); i !== -1; i = path.indexOf('/', i + 1)) {
    const prefix = path.slice(0, i)
    const name = path.slice(i + 1)
    if (name && Buffer.byteLength(prefix) <= 155 && Buffer.byteLength(name) <= 100) return { name, prefix }
  }
  throw new Error(`path too long for ustar: ${path}`)
}

const header = ({ path, size, mode, mtime }) => {
  const { name, prefix } = splitPath(path)
  const block = Buffer.alloc(BLOCK)
  const text = (value, offset, width) => block.write(value, offset, width, 'utf8')
  const octal = (value, offset, width) => text(value.toString(8).padStart(width - 1, '0') + '\0', offset, width)
  text(name, 0, 100)
  octal(mode, 100, 8)
  octal(0, 108, 8) // uid
  octal(0, 116, 8) // gid
  octal(size, 124, 12)
  octal(mtime, 136, 12)
  block.fill(' ', 148, 156) // the checksum is summed with its own field as spaces
  text('0', 156, 1) // regular file
  text('ustar\x0000', 257, 8)
  text('root', 265, 32)
  text('root', 297, 32)
  octal(0, 329, 8)
  octal(0, 337, 8)
  text(prefix, 345, 155)
  const sum = block.reduce((total, byte) => total + byte, 0)
  text(sum.toString(8).padStart(6, '0') + '\0 ', 148, 8)
  return block
}

// files: [{ path, data, mode }], written in the order given.
export const ustarGz = (files, { mtime = Math.floor(Date.now() / 1000) } = {}) => {
  const parts = []
  for (const { path, data, mode = 0o644 } of files) {
    parts.push(header({ path, size: data.length, mode, mtime }), data)
    const pad = (BLOCK - (data.length % BLOCK)) % BLOCK
    if (pad) parts.push(Buffer.alloc(pad))
  }
  parts.push(Buffer.alloc(BLOCK * 2))
  return gzipSync(Buffer.concat(parts), { level: 9 })
}
