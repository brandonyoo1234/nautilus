import type { ApiRequest, ApiResponse } from './_types.js'
import { bearerToken, getProject, handleError, relay, relayUrl, requireMethod, requireOwner, sendJson } from './_shared.js'

function room(request: ApiRequest) {
  return Buffer.from(bearerToken(request), 'utf8').toString('base64url')
}

export default async function handler(request: ApiRequest, response: ApiResponse) {
  try {
    requireMethod(request, ['GET'])
    if (relayUrl()) {
      try {
        await relay(request, `/room/${room(request)}`)
        return sendJson(response, 200, { connected: true, project: 'Local folder', repository: 'Local folder' })
      } catch {
        // A GitHub owner token may still be in use; preserve the existing path.
      }
    }
    requireOwner(request)
    const { project, repository } = getProject()
    return sendJson(response, 200, { connected: true, project, repository })
  } catch (error) {
    return handleError(response, error)
  }
}
