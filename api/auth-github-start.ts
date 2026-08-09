import type { ApiRequest, ApiResponse } from './_types.js'
import { githubStart } from './_auth.js'
import { handleError, requireMethod } from './_shared.js'

export default function handler(request: ApiRequest, response: ApiResponse) {
  try {
    requireMethod(request, ['GET'])
    return githubStart(request, response)
  } catch (error) {
    return handleError(response, error)
  }
}

