import { constants } from 'node:fs'
import { copyFile, link, stat } from 'node:fs/promises'

const HARDLINK_FALLBACK_CODES = new Set(['EPERM', 'ENOTSUP', 'EOPNOTSUPP', 'EXDEV', 'EMLINK'])

export interface PublishOutputDependencies {
  linkFile?: (existingPath: string, newPath: string) => Promise<void>
  copyFileExclusive?: (src: string, dest: string) => Promise<void>
}

export async function publishOutput(
  temporaryPath: string,
  finalPath: string,
  dependencies: PublishOutputDependencies = {}
): Promise<void> {
  const stats = await stat(temporaryPath)

  if (!stats.isFile() || stats.size === 0) {
    throw new Error('Conversion produced an invalid output file.')
  }

  const linkFile = dependencies.linkFile ?? link
  const copyFileExclusive =
    dependencies.copyFileExclusive ?? ((src, dest) => copyFile(src, dest, constants.COPYFILE_EXCL))

  try {
    await linkFile(temporaryPath, finalPath)
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    if (code === 'EEXIST') {
      throw new Error(`Output already exists: ${finalPath}`, {
        cause: error
      })
    }

    if (code && HARDLINK_FALLBACK_CODES.has(code)) {
      try {
        await copyFileExclusive(temporaryPath, finalPath)
        return
      } catch (copyError) {
        if ((copyError as NodeJS.ErrnoException).code === 'EEXIST') {
          throw new Error(`Output already exists: ${finalPath}`, {
            cause: copyError
          })
        }

        throw copyError
      }
    }

    throw error
  }
}
