import { execFile, spawn } from 'node:child_process'

export interface ProcessResult {
  exitCode: number | null
  stdout: string
  stderr: string
}

export class ProcessAbortedError extends Error {
  constructor(message = 'Process aborted') {
    super(message)
    this.name = 'ProcessAbortedError'
  }
}

export function isAbortError(error: unknown): boolean {
  return (
    error instanceof ProcessAbortedError ||
    (error instanceof Error &&
      (error.name === 'AbortError' || error.name === 'ProcessAbortedError'))
  )
}

export interface ProcessOptions {
  timeoutMs?: number
  cwd?: string
  maxOutputBytes?: number
  killGraceMs?: number
  signal?: AbortSignal
}

export function formatProcessOutput(result: ProcessResult, maxLength = 500): string {
  const detail = [result.stderr.trim(), result.stdout.trim()].filter(Boolean).join('\n')
  if (detail.length <= maxLength) {
    return detail
  }
  return `${detail.slice(0, maxLength)}...`
}

export function runProcess(
  executable: string,
  args: string[],
  options: ProcessOptions = {}
): Promise<ProcessResult> {
  const {
    timeoutMs = 30_000,
    cwd,
    maxOutputBytes = 1024 * 1024,
    killGraceMs = 2000,
    signal
  } = options
  const isWindows = process.platform === 'win32'

  for (const [name, value] of Object.entries({
    timeoutMs,
    maxOutputBytes,
    killGraceMs
  })) {
    if (!Number.isSafeInteger(value) || value <= 0) {
      return Promise.reject(new RangeError(`${name} must be a positive integer`))
    }
  }

  if (signal?.aborted) {
    return Promise.reject(new ProcessAbortedError())
  }

  return new Promise<ProcessResult>((resolve, reject) => {
    const child = spawn(executable, args, {
      cwd,
      windowsHide: true,
      shell: false,
      detached: !isWindows,
      stdio: ['ignore', 'pipe', 'pipe']
    })

    const stdoutChunks: Buffer[] = []
    const stderrChunks: Buffer[] = []

    let outputBytes = 0
    let failure: Error | null = null
    let settled = false
    let graceTimer: NodeJS.Timeout | undefined
    let settleTimer: NodeJS.Timeout | undefined

    const terminateProcess = (force: boolean): void => {
      const pid = child.pid
      if (pid == undefined) return

      if (isWindows) {
        execFile(
          'taskkill',
          ['/PID', String(pid), '/T', '/F'],
          { windowsHide: true, timeout: killGraceMs },
          (error) => {
            if (error && !settled) {
              child.kill()
            }
          }
        )
        return
      }
      try {
        process.kill(-pid, force ? 'SIGKILL' : 'SIGTERM')
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== 'ESRCH') {
          child.kill(force ? 'SIGKILL' : 'SIGTERM')
        }
      }
    }

    const scheduleForcedSettlement = (): void => {
      const settleDelayMs = killGraceMs + Math.min(killGraceMs, 1000)
      settleTimer = setTimeout(() => {
        if (settled) return
        if (isWindows) {
          child.kill()
        }
        child.stdout.destroy()
        child.stderr.destroy()
        finish(failure ?? new Error('Process failed to terminate'))
      }, settleDelayMs)
    }

    const requestTermination = (error: Error): void => {
      if (settled || failure) return

      failure = error
      terminateProcess(false)

      if (!isWindows) {
        graceTimer = setTimeout(() => {
          if (!settled) {
            terminateProcess(true)
          }
        }, killGraceMs)
      }

      scheduleForcedSettlement()
    }

    const collectOutput = (chunk: Buffer, destination: Buffer[]): void => {
      if (failure) return

      const remaining = maxOutputBytes - outputBytes

      if (chunk.length > remaining) {
        requestTermination(new Error(`Process output exceeded ${maxOutputBytes} bytes`))
        return
      }

      destination.push(chunk)
      outputBytes += chunk.length
    }

    child.stdout.on('data', (chunk: Buffer) => {
      collectOutput(chunk, stdoutChunks)
    })

    child.stderr.on('data', (chunk: Buffer) => {
      collectOutput(chunk, stderrChunks)
    })

    const timeout = setTimeout(() => {
      requestTermination(new Error(`Process timed out after ${timeoutMs}ms`))
    }, timeoutMs)

    const onAbort = (): void => {
      requestTermination(new ProcessAbortedError())
    }
    signal?.addEventListener('abort', onAbort, { once: true })

    const cleanup = (): void => {
      clearTimeout(timeout)
      signal?.removeEventListener('abort', onAbort)
      if (graceTimer) clearTimeout(graceTimer)
      if (settleTimer) clearTimeout(settleTimer)
    }

    const finish = (error?: Error, result?: ProcessResult): void => {
      if (settled) return
      settled = true
      cleanup()

      if (error) {
        reject(error)
      } else if (result) {
        resolve(result)
      }
    }

    child.on('error', (error) => {
      if (!failure) failure = error
      if (child.pid === undefined) {
        finish(failure)
      }
    })

    child.on('close', (code, signal) => {
      if (failure) {
        finish(failure)
        return
      }

      const stdout = Buffer.concat(stdoutChunks).toString('utf8')
      const stderr = Buffer.concat(stderrChunks).toString('utf8')

      if (code === 0) {
        finish(undefined, {
          exitCode: code,
          stdout,
          stderr
        })
        return
      }

      finish(new Error(`Process failed (code=${code}, signal=${signal}): ${stderr}`))
    })
  })
}
