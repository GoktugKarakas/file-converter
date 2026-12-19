import type { ConversionRequest, ConversionResult, SupportedFormat } from '../../shared/conversion'

export interface ConvertOptions {
  signal?: AbortSignal
}

export interface ConversionEngine {
  readonly id: string

  isAvailable(): Promise<boolean>
  supports(source: string, target: SupportedFormat): boolean
  convert(request: ConversionRequest, options?: ConvertOptions): Promise<ConversionResult>
}
