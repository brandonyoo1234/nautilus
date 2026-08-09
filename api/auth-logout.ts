import type { ApiRequest, ApiResponse } from './_types.js'
import { clearSession } from './_auth.js'
import { handleError, requireMethod, sendJson } from './_shared.js'

export default function handler(request: ApiRequest, response: ApiResponse) {
  try {
    requireMethod(request, ['POST'])
    clearSession(response)
    return sendJson(response, 200, { signedIn: false })
  } catch (error) {
    return handleError(response, error)
  }
}

