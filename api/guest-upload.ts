import { put } from '@vercel/blob'
import type { ApiRequest, ApiResponse } from './_types.js'
import { getGuestWorkspace, setGuestWorkspace } from './_auth.js'
import { ApiError, handleError, requireMethod, sendJson } from './_shared.js'

const MAX_BYTES = 4 * 1024 * 1024

export default async function handler(request: ApiRequest, response: ApiResponse) {
  try {
    requireMethod(request, ['POST'])
    const workspace = getGuestWorkspace(request)
    if (!workspace) throw new ApiError(401, 'Create a hosted workspace before uploading a project.')
    const body = request.body as Record<string, unknown> | undefined
    const filename = typeof body?.filename === 'string' ? body.filename.trim() : ''
    const encoded = typeof body?.data === 'string' ? body.data : ''
    if (!filename.toLowerCase().endsWith('.zip')) throw new ApiError(400, 'Upload your project as a .zip file.')
    if (!encoded) throw new ApiError(400, 'Choose a project ZIP to upload.')
    const buffer = Buffer.from(encoded, 'base64')
    if (!buffer.length || buffer.length > MAX_BYTES) throw new ApiError(413, 'This starter upload must be 4 MB or smaller.')
    const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, '-').slice(-120)
    const pathname = `guest-workspaces/${workspace.id}/${safeName}`
    const blob = await put(pathname, buffer, { access: 'private', contentType: 'application/zip', addRandomSuffix: false })
    const next = { ...workspace, uploadPath: blob.pathname }
    setGuestWorkspace(response, next)
    return sendJson(response, 201, { workspace: next, status: 'stored', runner: process.env.NAUTILUS_RUNNER_URL ? 'available' : 'pending' })
  } catch (error) {
    return handleError(response, error)
  }
}
