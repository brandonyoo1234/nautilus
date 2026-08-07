import type { ApiRequest, ApiResponse } from './_types.js'
import { createTask, handleError, listTasks, requireMethod, requireOwner, sendJson } from './_shared.js'

export default async function handler(request: ApiRequest, response: ApiResponse) {
  try {
    requireMethod(request, ['GET', 'POST'])
    requireOwner(request)

    if (request.method === 'GET') {
      return sendJson(response, 200, { tasks: await listTasks() })
    }

    return sendJson(response, 202, { task: await createTask(request.body) })
  } catch (error) {
    return handleError(response, error)
  }
}
