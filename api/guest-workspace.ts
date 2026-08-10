import type { ApiRequest, ApiResponse } from './_types.js'
import { createGuestWorkspace, getGuestWorkspace } from './_auth.js'
import { ApiError, handleError, requireMethod, sendJson } from './_shared.js'

const MAX_NAME = 80

export default async function handler(request: ApiRequest, response: ApiResponse) {
  try {
    requireMethod(request, ['GET', 'POST'])
    if (request.method === 'GET') return sendJson(response, 200, { workspace: getGuestWorkspace(request) })
    const body = request.body as Record<string, unknown> | undefined
    const name = typeof body?.name === 'string' ? body.name.trim().replace(/\s+/g, ' ') : ''
    if (!name || name.length > MAX_NAME) throw new ApiError(400, 'Give your workspace a short name.')
    return sendJson(response, 201, { workspace: createGuestWorkspace(response, name) })
  } catch (error) {
    return handleError(response, error)
  }
}
