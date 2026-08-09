import type { ApiRequest, ApiResponse } from './_types.js'
import { githubCallback } from './_auth.js'
import { handleError, requireMethod } from './_shared.js'

export default async function handler(request: ApiRequest, response: ApiResponse) {
  try {
    requireMethod(request, ['GET'])
    const code = typeof request.query.code === 'string' ? request.query.code : ''
    const state = typeof request.query.state === 'string' ? request.query.state : ''
    if (!code || !state) throw new Error('GitHub did not return a complete sign-in response.')
    return await githubCallback(request, response, code, state)
  } catch (error) {
    return handleError(response, error)
  }
}

