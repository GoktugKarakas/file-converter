import type { ConversionState } from '../../../shared/conversion'

export type ConversionActionId = 'convert' | 'cancel' | 'clear' | 'retry' | 'openOutputFolder'

export type ConversionActionEmphasis = 'primary' | 'secondary'

export type ConversionActionDisabledTone = 'muted' | 'opacity' | 'none'

export type ConversionActionIcon = 'folder' | 'refresh'

export interface ConversionActionTooltip {
  label: string
  shortcut: string
}

export interface ConversionActionItem {
  id: ConversionActionId
  label: string
  emphasis: ConversionActionEmphasis
  disabledTone: ConversionActionDisabledTone
  disabled: boolean
  icon?: ConversionActionIcon
  tooltip?: ConversionActionTooltip
}

export interface ConversionActionBarPresentation {
  layout: 'single' | 'split'
  actions: ConversionActionItem[]
}

export interface ConversionActionPresentationInput {
  state: ConversionState
  fileCount: number
  hasOutputDirectory: boolean
  hasAvailableEngine: boolean
  resultDirectory: string
  canConvert: boolean
  canRetry: boolean
  canCancel: boolean
  canClear: boolean
  isCancelling: boolean
  startConversionShortcut: string
  openOutputDirectoryShortcut: string
}

export function getConvertButtonLabel(
  fileCount: number,
  hasOutputDirectory: boolean,
  hasAvailableEngine: boolean
): string {
  if (fileCount === 0) return 'Select files to convert'
  if (!hasOutputDirectory) return 'Select an output folder'
  if (!hasAvailableEngine) return 'No conversion engine available'
  return `Convert ${fileCount} file${fileCount === 1 ? '' : 's'}`
}

function createClearAction(label: string, canClear: boolean): ConversionActionItem {
  return {
    id: 'clear',
    label,
    emphasis: 'secondary',
    disabledTone: 'none',
    disabled: !canClear
  }
}

function createRetryAction(
  emphasis: ConversionActionEmphasis,
  canRetry: boolean,
  shortcut: string
): ConversionActionItem {
  return {
    id: 'retry',
    label: 'Retry failed',
    emphasis,
    disabledTone: 'opacity',
    disabled: !canRetry,
    icon: 'refresh',
    tooltip: {
      label: 'Retry failed items',
      shortcut
    }
  }
}

function createOpenOutputFolderAction(
  resultDirectory: string,
  shortcut: string
): ConversionActionItem {
  return {
    id: 'openOutputFolder',
    label: 'Open output folder',
    emphasis: 'primary',
    disabledTone: 'opacity',
    disabled: !resultDirectory,
    icon: 'folder',
    tooltip: {
      label: `Open latest successful output folder: ${resultDirectory}`,
      shortcut
    }
  }
}

export function getConversionActionPresentation(
  input: ConversionActionPresentationInput
): ConversionActionBarPresentation {
  switch (input.state) {
    case 'idle':
    case 'ready':
      return {
        layout: 'single',
        actions: [
          {
            id: 'convert',
            label: getConvertButtonLabel(
              input.fileCount,
              input.hasOutputDirectory,
              input.hasAvailableEngine
            ),
            emphasis: 'primary',
            disabledTone: 'muted',
            disabled: !input.canConvert,
            tooltip: {
              label: 'Start conversion',
              shortcut: input.startConversionShortcut
            }
          }
        ]
      }
    case 'converting':
      return {
        layout: 'single',
        actions: [
          {
            id: 'cancel',
            label: input.isCancelling ? 'Cancelling...' : 'Cancel conversion',
            emphasis: 'secondary',
            disabledTone: 'opacity',
            disabled: !input.canCancel
          }
        ]
      }
    case 'completed':
      return {
        layout: 'split',
        actions: [
          createClearAction('Convert more', input.canClear),
          createOpenOutputFolderAction(input.resultDirectory, input.openOutputDirectoryShortcut)
        ]
      }
    case 'partial':
      return {
        layout: 'split',
        actions: [
          createRetryAction('secondary', input.canRetry, input.startConversionShortcut),
          createOpenOutputFolderAction(input.resultDirectory, input.openOutputDirectoryShortcut)
        ]
      }
    case 'failed':
      return {
        layout: 'split',
        actions: [
          createClearAction('Clear', input.canClear),
          createRetryAction('primary', input.canRetry, input.startConversionShortcut)
        ]
      }
  }
}
