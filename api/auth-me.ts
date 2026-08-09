import type { ApiRequest, ApiResponse } from './_types.js'
import { getGitHubSession, getWorkspace } from './_auth.js'
import { handleError, requireMethod, sendJson } from './_shared.js'

export default function handler(request: ApiRequest, response: ApiResponse) {
  try {
    requireMethod(request, ['GET'])
    const session = getGitHubSession(request)
    return sendJson(response, 200, { signedIn: Boolean(session), user: session ? { login: session.login, userId: session.userId } : null, workspace: getWorkspace(request) })
  } catch (error) {
    return handleError(response, error)
  }
}
