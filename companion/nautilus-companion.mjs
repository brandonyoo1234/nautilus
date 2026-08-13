#!/usr/bin/env node
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import process from 'node:process'

const appUrl = (process.env.NAUTILUS_URL || '').replace(/\/$/, '')
const pairingToken = process.env.NAUTILUS_PAIRING_TOKEN || ''
const relayUrl = (process.env.NAUTILUS_RELAY_URL || '').replace(/\/$/, '')
const relaySecret = process.env.NAUTILUS_RELAY_SECRET || pairingToken
const repoRoot = process.env.NAUTILUS_ROOT || process.cwd()
const intervalMs = Number(process.env.NAUTILUS_POLL_MS || 5000)
const agent = (process.env.NAUTILUS_AGENT || 'claude').toLowerCase()
const agentCommand = process.env.NAUTILUS_AGENT_COMMAND || (agent === 'codex' ? 'codex' : 'claude')

if (!appUrl || !pairingToken) {
  console.error('Set NAUTILUS_URL and NAUTILUS_PAIRING_TOKEN before starting the companion.')
  process.exit(1)
}
if (!existsSync(repoRoot)) {
  console.error(`The Nautilus project folder does not exist: ${repoRoot}`)
  process.exit(1)
}

const headers = { Authorization: `Bearer ${pairingToken}`, Accept: 'application/json', 'Content-Type': 'application/json' }
let busy = false

function roomKey(value) { return Buffer.from(value, 'utf8').toString('base64url') }

async function api(method = 'GET', body) {
  const endpoint = relayUrl ? `${relayUrl}/room/${roomKey(pairingToken)}` : `${appUrl}/api/companion`
  const response = await fetch(endpoint, { method, headers: { ...headers, ...(relayUrl ? { Authorization: `Bearer ${relaySecret}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) })
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(payload.error || `Nautilus returned ${response.status}`)
  return payload
}

function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: repoRoot, env: process.env, stdio: ['ignore', 'pipe', 'pipe'], ...options })
    let output = ''
    child.stdout.on('data', (chunk) => { output += chunk.toString() })
    child.stderr.on('data', (chunk) => { output += chunk.toString() })
    child.on('error', reject)
    child.on('close', (code) => resolve({ code: code ?? 1, output: output.slice(-12000) }))
  })
}

async function work(task) {
  const gitRepo = (await run('git', ['rev-parse', '--is-inside-work-tree'])).code === 0
  const clean = gitRepo ? await run('git', ['status', '--short']) : { output: '' }
  if (gitRepo && clean.output.trim()) {
    await api('POST', { type: 'claim', id: task.id })
    await api('POST', { type: 'result', id: task.id, status: 'failed', summary: 'The companion stopped because the project folder has uncommitted changes. Commit or stash them, then retry.' })
    return
  }
  await api('POST', { type: 'claim', id: task.id })
  const localBranch = gitRepo ? `nautilus/${task.id}` : undefined
  const branch = gitRepo ? await run('git', ['switch', '-c', localBranch]) : { code: 0, output: '' }
  if (gitRepo && branch.code !== 0) {
    await api('POST', { type: 'result', id: task.id, status: 'failed', summary: branch.output })
    return
  }
  console.log(`Working on ${task.title}`)
  const prompt = [
    `You are working in the Nautilus project folder. Complete this request directly in the files:`,
    task.instructions,
    task.success ? `Success criteria:\n${task.success}` : '',
    task.avoid ? `Avoid:\n${task.avoid}` : '',
    'Make the changes, run the most relevant checks, and summarize exactly what changed. Do not commit or push; Nautilus will handle approval.',
  ].filter(Boolean).join('\n\n')
  const agentEnv = { ...process.env }
  const agentArgs = agent === 'claude'
    ? ['-p', prompt, '--permission-mode', 'acceptEdits']
    : agent === 'codex'
      ? ['exec', '--ephemeral', '--ignore-user-config', '--sandbox', 'workspace-write', prompt]
      : customArgs(prompt)
  if (agent === 'claude') {
    delete agentEnv.ANTHROPIC_API_KEY
    delete agentEnv.ANTHROPIC_AUTH_TOKEN
  }
  if (agent === 'codex') delete agentEnv.OPENAI_API_KEY
  const result = await run(agentCommand, agentArgs, { env: agentEnv })
  const diff = gitRepo ? await run('git', ['diff', '--stat']) : { output: 'Local folder is not a Git repository; changes remain on this computer.' }
  const status = result.code === 0 ? 'ready' : 'failed'
  await api('POST', { type: 'result', id: task.id, status, ...(localBranch ? { localBranch } : {}), summary: `${result.output}\n\n${diff.output}`.trim() })
  console.log(status === 'ready' ? `Ready for review: ${task.title}` : `Claude Code failed: ${task.title}`)
}

function customArgs(prompt) {
  const raw = process.env.NAUTILUS_AGENT_ARGS || '["{prompt}"]'
  let args
  try { args = JSON.parse(raw) } catch { throw new Error('NAUTILUS_AGENT_ARGS must be a JSON array.') }
  if (!Array.isArray(args) || args.some((item) => typeof item !== 'string')) throw new Error('NAUTILUS_AGENT_ARGS must be a JSON array of strings.')
  const replaced = args.map((item) => item.replaceAll('{prompt}', prompt))
  return replaced.some((item) => item.includes(prompt)) ? replaced : [...replaced, prompt]
}

async function push(command) {
  const gitRepo = (await run('git', ['rev-parse', '--is-inside-work-tree'])).code === 0
  if (!gitRepo) {
    await api('POST', { type: 'command-complete', id: command.id, action: 'push' })
    console.log(`Saved approved changes locally for ${command.id}`)
    return
  }
  const status = await run('git', ['status', '--short'])
  if (command.action !== 'rollback' && !status.output.trim()) {
    await api('POST', { type: 'command-complete', id: command.id })
    return
  }
  const record = await api('GET')
  const task = record.records?.find((item) => item.id === command.id)
  const title = task?.title || command.id
  const branch = task?.localBranch || `nautilus/${command.id}`
  const switched = await run('git', ['switch', branch])
  if (switched.code !== 0) throw new Error(switched.output)
  if (command.action === 'rollback') {
    const reverted = await run('git', ['revert', '--no-edit', 'HEAD'])
    if (reverted.code !== 0) throw new Error(reverted.output)
    const pushedRollback = await run('git', ['push', '--set-upstream', 'origin', branch])
    if (pushedRollback.code !== 0) throw new Error(pushedRollback.output)
    await api('POST', { type: 'command-complete', id: command.id, action: 'rollback' })
    console.log(`Rolled back the approved change for ${title}`)
    return
  }
  const add = await run('git', ['add', '-A'])
  if (add.code !== 0) throw new Error(add.output)
  const commit = await run('git', ['commit', '-m', `nautilus: ${title}`])
  if (commit.code !== 0) throw new Error(commit.output)
  const pushed = await run('git', ['push', '--set-upstream', 'origin', branch])
  if (pushed.code !== 0) throw new Error(pushed.output)
  await api('POST', { type: 'command-complete', id: command.id, action: 'push' })
  console.log(`Pushed approved changes for ${title}`)
}

async function tick() {
  if (busy) return
  busy = true
  try {
    const payload = await api()
    const task = payload.tasks?.[0]
    if (task) await work(task)
    const command = payload.commands?.[0]
    if (command?.action === 'push') await push(command)
  } catch (error) {
    console.error(error instanceof Error ? error.message : error)
  } finally {
    busy = false
  }
}

console.log(`Nautilus companion watching ${repoRoot}`)
await tick()
setInterval(() => void tick(), intervalMs)
