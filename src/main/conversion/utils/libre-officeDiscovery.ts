import path from 'node:path'

import { runProcess, type ProcessOptions, type ProcessResult } from './processRunner'

export interface DiscoveryDependencies {
  executeProcess?: (
    executable: string,
    args: string[],
    options?: ProcessOptions
  ) => Promise<ProcessResult>
  candidates?: string[]
}

const DISCOVERY_PROCESS_OPTIONS: ProcessOptions = {
  timeoutMs: 5000,
  killGraceMs: 1000,
  maxOutputBytes: 64 * 1024
}

//TODO: revisit other operating systems path-finding of libre office
function getExecutableCandidates(): string[] {
  switch (process.platform) {
    case 'win32':
      return [
        'soffice.com',
        path.join(
          process.env.PROGRAMFILES ?? 'C:\\Program Files',
          'LibreOffice',
          'program',
          'soffice.com'
        ),
        path.join(
          process.env['PROGRAMFILES(X86)'] ?? 'C:\\Program Files (x86)',
          'LibreOffice',
          'program',
          'soffice.com'
        )
      ]

    case 'darwin':
      return ['soffice', '/Applications/LibreOffice.app/Contents/MacOS/soffice']

    case 'linux':
      return ['libreoffice', 'soffice', '/usr/bin/libreoffice', '/usr/bin/soffice']

    default:
      return []
  }
}

async function checkExecutable(
  executable: string,
  executeProcess: NonNullable<DiscoveryDependencies['executeProcess']>
): Promise<boolean> {
  try {
    await executeProcess(executable, ['--version'], DISCOVERY_PROCESS_OPTIONS)
    return true
  } catch {
    return false
  }
}

export async function findLibreOfficeExecutable(
  dependencies: DiscoveryDependencies = {}
): Promise<string | null> {
  const executeProcess = dependencies.executeProcess ?? runProcess
  const candidates = dependencies.candidates ?? getExecutableCandidates()

  for (const candidate of candidates) {
    if (await checkExecutable(candidate, executeProcess)) {
      return candidate
    }
  }
  return null
}
