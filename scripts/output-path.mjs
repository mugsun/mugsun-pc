import { lstatSync, realpathSync } from 'node:fs'
import { join, parse, resolve, sep } from 'node:path'

export class OutputPathError extends Error {
  constructor() {
    super(
      'Unsafe --out path. Use a dedicated directory without traversal, symlinks or special files.'
    )
  }
}

// Validate the original spelling before resolve() can erase parent segments.
// Accept only the OS-owned macOS aliases, never an alias inside a user directory.
export function outputDirectory(value, { allowCwd = false } = {}) {
  if (!value.trim() || /\p{Cc}/u.test(value) || value.split(/[\\/]/).includes('..')) {
    throw new OutputPathError()
  }
  const absolute = resolve(value)
  const { root } = parse(absolute)
  if (absolute === root || (!allowCwd && absolute === process.cwd())) throw new OutputPathError()
  let parent = root
  for (const name of absolute.slice(root.length).split(sep)) {
    parent = join(parent, name)
    const stat = lstatSync(parent, { throwIfNoEntry: false })
    if (!stat || stat.isDirectory()) continue
    if (
      process.platform === 'darwin' &&
      (parent === '/tmp' || parent === '/var') &&
      stat.isSymbolicLink() &&
      realpathSync(parent) === '/private' + parent
    ) {
      parent = '/private' + parent
      continue
    }
    throw new OutputPathError()
  }
  return parent
}

export function outputFile(file) {
  const stat = lstatSync(file, { throwIfNoEntry: false })
  if (stat && (!stat.isFile() || stat.nlink !== 1)) throw new OutputPathError()
  return stat
}
