import type { ApiRequest, ApiResponse } from './_types.js'
import { acceptTask, ApiError, handleError, requireMethod, requireOwner, sendJson } from './_shared.js'

export default async function handler(request: ApiRequest, response: ApiResponse) {
  try {
    requireMethod(request, ['POST'])
    requireOwner(request)
    const body = request.body && typeof request.body === 'object' ? request.body as Record<string, unknown> : {}
    const id = typeof body.id === 'string' ? body.id : ''
    if (!id) throw new ApiError(400, 'Choose a task first.')
    return sendJson(response, 200, { task: await acceptTask(id) })
  } catch (error) {
    return handleError(response, error)
  }
}
