export type OperationalErrorOperation =
  'select-files' | 'inspect-files' | 'select-output-directory' | 'open-output-directory'

export interface OperationalError {
  operation: OperationalErrorOperation
  message: string
}

export interface FeedbackState {
  notice: string | null
  error: OperationalError | null
}

export type DirectorySelectionResult =
  | { status: 'selected'; directory: string }
  | { status: 'cancelled' }
  | { status: 'error'; message: string }

export const EMPTY_FEEDBACK: FeedbackState = {
  notice: null,
  error: null
}

export function formatErrorMessage(
  error: unknown,
  fallback = 'An unexpected error occurred'
): string {
  const raw =
    error instanceof Error ? error.message : typeof error === 'string' ? error : String(error)
  const trimmed = raw.trim()
  return trimmed.length > 0 ? trimmed : fallback
}

export function setInfoNotice(state: FeedbackState, notice: string | null): FeedbackState {
  if (state.notice === notice) return state
  return { ...state, notice }
}

export function updateInfoNotice(
  state: FeedbackState,
  updater: (previous: string | null) => string | null
): FeedbackState {
  return setInfoNotice(state, updater(state.notice))
}

export function dismissInfoNotice(state: FeedbackState): FeedbackState {
  return setInfoNotice(state, null)
}

export function setOperationalError(
  state: FeedbackState,
  operation: OperationalErrorOperation,
  message: string
): FeedbackState {
  return { ...state, error: { operation, message } }
}

export function clearOperationalError(
  state: FeedbackState,
  operation?: OperationalErrorOperation
): FeedbackState {
  if (state.error === null) return state
  if (operation !== undefined && state.error.operation !== operation) return state
  return { ...state, error: null }
}

export function resetFeedback(): FeedbackState {
  return EMPTY_FEEDBACK
}

export async function selectDirectorySafely(
  selectDirectory: () => Promise<string | null>
): Promise<DirectorySelectionResult> {
  try {
    const selected = await selectDirectory()
    if (selected === null) {
      return { status: 'cancelled' }
    }
    return { status: 'selected', directory: selected }
  } catch (error) {
    return { status: 'error', message: formatErrorMessage(error) }
  }
}
