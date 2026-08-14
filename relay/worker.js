/**
 * Nautilus local relay.
 * Stores only task instructions, status, and short agent summaries. Project
 * files and provider credentials never pass through this service.
 */
export class NautilusRoom {
  constructor(state) { this.state = state; this.storage = state.storage }

  async read() {
    return (await this.storage.get('state')) || { tasks: [], commands: [] }
  }

  async write(value) {
    value.tasks = value.tasks.slice(-50)
    value.commands = value.commands.slice(-20)
    await this.storage.put('state', value)
    return value
  }

  async fetch(request) {
    const current = await this.read()
    if (request.method === 'GET') return json({ tasks: current.tasks.filter((task) => task.status === 'queued'), commands: current.commands, records: current.tasks })
    if (request.method !== 'POST') return json({ error: 'Method not supported.' }, 405)
    const declaredLength = Number(request.headers.get('content-length') || 0)
    if (declaredLength > 65536) return json({ error: 'That request is too large.' }, 413)
    const rawBody = await request.text()
    if (rawBody.length > 65536) return json({ error: 'That request is too large.' }, 413)
    const body = (() => { try { const value = JSON.parse(rawBody); return value && typeof value === 'object' ? value : {} } catch { return {} } })()
    const now = new Date().toISOString()
    const id = typeof body.id === 'string' ? body.id : ''
    if (body.type === 'create') {
      const task = { id: crypto.randomUUID().replaceAll('-', '').slice(0, 12), title: String(body.title || 'Untitled task').slice(0, 180), instructions: String(body.instructions || '').slice(0, 12000), success: typeof body.success === 'string' ? body.success.slice(0, 3000) : undefined, avoid: typeof body.avoid === 'string' ? body.avoid.slice(0, 3000) : undefined, status: 'queued', execution: 'companion', createdAt: now, updatedAt: now }
      current.tasks.push(task)
      await this.write(current)
      return json({ task }, 202)
    }
    const task = current.tasks.find((item) => item.id === id)
    if (!task) return json({ error: 'That local task no longer exists.' }, 404)
    if (body.type === 'claim') { if (task.status !== 'queued') return json({ error: 'That task is no longer queued.' }, 409); task.status = 'working' }
    else if (body.type === 'result') { if (task.status !== 'working') return json({ error: 'That task is not being worked on.' }, 409); task.status = body.status === 'failed' ? 'failed' : 'ready'; task.summary = typeof body.summary === 'string' ? body.summary.slice(0, 4000) : task.summary; task.localBranch = typeof body.localBranch === 'string' ? body.localBranch.slice(0, 120) : task.localBranch }
    else if (body.type === 'accept') { if (task.status !== 'ready') return json({ error: 'Only a ready task can be accepted.' }, 409); task.status = 'accepted'; current.commands.push({ id, action: 'push', createdAt: now }) }
    else if (body.type === 'rollback') { if (task.status !== 'accepted') return json({ error: 'Only an accepted task can be rolled back.' }, 409); task.status = 'working'; current.commands.push({ id, action: 'rollback', createdAt: now }) }
    else if (body.type === 'command-complete') { if (task.status !== 'accepted' && task.status !== 'working') return json({ error: 'That task has no active command.' }, 409); current.commands = current.commands.filter((command) => command.id !== id); task.status = 'accepted' }
    else return json({ error: 'Unsupported relay event.' }, 400)
    task.updatedAt = now
    await this.write(current)
    return json({ task }, 200)
  }
}

function json(value, status = 200) { return new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' } }) }

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    if (!url.pathname.startsWith('/room/')) return json({ service: 'nautilus-relay', status: 'ok' })
    const roomId = url.pathname.slice('/room/'.length).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 512)
    if (!roomId) return json({ error: 'Room is required.' }, 400)
    const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') || ''
    if (!token || !constantTime(token, decodeRoom(roomId))) return json({ error: 'Invalid relay token.' }, 401)
    const id = env.NAUTILUS_ROOM.idFromName(roomId)
    return env.NAUTILUS_ROOM.get(id).fetch(request)
  },
}

function constantTime(a, b) {
  if (a.length !== b.length) return false
  let result = 0
  for (let index = 0; index < a.length; index += 1) result |= a.charCodeAt(index) ^ b.charCodeAt(index)
  return result === 0
}

function decodeRoom(value) {
  try { return atob(value.replaceAll('-', '+').replaceAll('_', '/') + '='.repeat((4 - value.length % 4) % 4)) }
  catch { return '' }
}
