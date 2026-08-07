import type { ApiRequest, ApiResponse } from './_types.js'
import { getProject, handleError, requireMethod, requireOwner, sendJson } from './_shared.js'

export default async function handler(request: ApiRequest, response: ApiResponse) {
  try {
    requireMethod(request, ['GET'])
    requireOwner(request)
    const { project, repository } = getProject()
    return sendJson(response, 200, { connected: true, project, repository })
  } catch (error) {
    return handleError(response, error)
  }
}
