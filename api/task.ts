import type { ApiRequest, ApiResponse } from './_types.js'
import { ApiError, getTask, handleError, requireMethod, requireOwner, sendJson } from './_shared.js'

export default async function handler(request: ApiRequest, response: ApiResponse) {
  try {
    requireMethod(request, ['GET'])
    requireOwner(request)
    const id = Array.isArray(request.query.id) ? request.query.id[0] : request.query.id
    if (!id) throw new ApiError(400, 'Choose a task first.')
    return sendJson(response, 200, { task: await getTask(id) })
  } catch (error) {
    return handleError(response, error)
  }
}
