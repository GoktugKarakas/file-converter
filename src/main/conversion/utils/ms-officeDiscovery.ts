import path from 'node:path'

import { runProcess, type ProcessOptions, type ProcessResult } from './processRunner'

export type MsOfficeApp = 'word' | 'excel' | 'powerpoint'

export interface MsOfficeAvailability {
  powershellPath: string
  apps: Record<MsOfficeApp, boolean>
}

export interface MsOfficeDiscoveryDependencies {
  platform?: NodeJS.Platform
  powershellCandidates?: string[]
  executeProcess?: (
    executable: string,
    args: string[],
    options?: ProcessOptions
  ) => Promise<ProcessResult>
}

const DISCOVERY_PROCESS_OPTIONS: ProcessOptions = {
  timeoutMs: 5000,
  killGraceMs: 1000,
  maxOutputBytes: 64 * 1024
}

const DISCOVERY_SCRIPT = [
  "$ErrorActionPreference = 'Stop'",
  "$apps = @{ word = 'Word.Application'; excel = 'Excel.Application'; powerpoint = 'PowerPoint.Application' }",
  '$result = @{}',
  'foreach ($key in $apps.Keys) {',
  '  $progId = $apps[$key]',
  '  $clsidPath = "Registry::HKEY_CLASSES_ROOT\\$progId\\CLSID"',
  "  $clsid = if (Test-Path $clsidPath) { (Get-ItemProperty -LiteralPath $clsidPath -ErrorAction SilentlyContinue).'(default)' } else { $null }",
  '  $hasServer = $false',
  '  if ($clsid) {',
  '    $hasServer = (Test-Path "Registry::HKEY_CLASSES_ROOT\\CLSID\\$clsid\\LocalServer32") -or (Test-Path "Registry::HKEY_CLASSES_ROOT\\WOW6432Node\\CLSID\\$clsid\\LocalServer32")',
  '  }',
  '  $result[$key] = $hasServer',
  '}',
  '$result | ConvertTo-Json -Compress'
].join('\n')

function getPowerShellCandidates(): string[] {
  return [
    path.join(
      process.env.SystemRoot ?? 'C:\\Windows',
      'System32',
      'WindowsPowerShell',
      'v1.0',
      'powershell.exe'
    ),
    'powershell.exe'
  ]
}

function parseAvailabilityJson(stdout: string): Record<MsOfficeApp, boolean> | null {
  try {
    const parsed: unknown = JSON.parse(stdout.trim())
    if (typeof parsed !== 'object' || parsed === null) {
      return null
    }

    const record = parsed as Record<string, unknown>
    if (
      typeof record.word !== 'boolean' ||
      typeof record.excel !== 'boolean' ||
      typeof record.powerpoint !== 'boolean'
    ) {
      return null
    }

    return {
      word: record.word,
      excel: record.excel,
      powerpoint: record.powerpoint
    }
  } catch {
    return null
  }
}

export async function findMsOfficeAvailability(
  dependencies: MsOfficeDiscoveryDependencies = {}
): Promise<MsOfficeAvailability | null> {
  const platform = dependencies.platform ?? process.platform
  if (platform !== 'win32') {
    return null
  }

  const executeProcess = dependencies.executeProcess ?? runProcess
  const candidates = dependencies.powershellCandidates ?? getPowerShellCandidates()

  for (const candidate of candidates) {
    let result: ProcessResult
    try {
      result = await executeProcess(
        candidate,
        ['-NoProfile', '-NonInteractive', '-Command', DISCOVERY_SCRIPT],
        DISCOVERY_PROCESS_OPTIONS
      )
    } catch {
      continue
    }

    const apps = parseAvailabilityJson(result.stdout)
    if (!apps) {
      continue
    }

    if (apps.word || apps.excel || apps.powerpoint) {
      return {
        powershellPath: candidate,
        apps
      }
    }

    return null
  }

  return null
}
