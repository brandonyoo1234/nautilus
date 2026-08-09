export interface ApiRequest {
  method?: string
  headers: Record<string, string | string[] | undefined>
  body?: unknown
  query: Record<string, string | string[] | undefined>
}

export interface ApiResponse {
  setHeader(name: string, value: string | string[]): void
  status(code: number): ApiResponse
  json(value: unknown): unknown
  redirect(url: string): unknown
}
