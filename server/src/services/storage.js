import { mkdir, writeFile, unlink, readFile } from 'node:fs/promises'
import { resolve, extname } from 'node:path'
import { fileTypeFromBuffer } from 'file-type'
import { env, random, log } from '../config/index.js'
import { reject } from '../utils/http.js'
import { missing, mutate, conflict } from './tenants.js'
import { activity, editable, task } from './tasks.js'

const root = resolve(env.UPLOAD_DIRECTORY)
const storage = {
  async put(key, bytes) {
    await mkdir(root, { recursive: true, mode: 0o700 })
    await writeFile(resolve(root, key), bytes, { flag: 'wx', mode: 0o600 })
  },
  read: (key) => readFile(resolve(root, key)),
  discard: (key) =>
    unlink(resolve(root, key)).catch(() => log.warn('Protected file cleanup failed')),
}
async function validate(file) {
  if (!file || !file.size) reject(400, 'Choose a nonempty file.')
  const originalName = file.originalname.normalize('NFC')
  const extension = extname(originalName)
    .slice(1)
    .toLowerCase()
    .replace(/^jpeg$/, 'jpg')
  if (
    originalName.length > 180 ||
    [...originalName].some((c) => c.charCodeAt(0) < 32) ||
    /[\\/:<>|"?*]/.test(originalName) ||
    !['png', 'jpg', 'pdf', 'docx', 'xlsx', 'pptx'].includes(extension)
  )
    reject(400, 'Use PNG, JPG, PDF, DOCX, XLSX or PPTX.')
  const type = await fileTypeFromBuffer(file.buffer).catch(() => null)
  if (!type || type.ext !== extension || type.mime !== file.mimetype)
    reject(400, 'File content does not match its format.')
  return { originalName, mimeType: type.mime, size: file.size, storageKey: random() }
}
export async function attachments(ctx, id) {
  await task(ctx, id)
  return ctx.db.attachments.list({ taskId: id }, '-storageKey -tenantId')
}
export async function upload(ctx, id, file) {
  editable((await task(ctx, id)).parent)
  const values = await validate(file)
  await storage.put(values.storageKey, file.buffer)
  try {
    return await mutate(ctx, 'attachments.create', async (current) => {
      const { item, parent } = await task(current, id)
      editable(parent)
      const [used] = await current.db.attachments.aggregate({}, [
        { $group: { _id: null, total: { $sum: '$size' } } },
      ])
      if ((used?.total || 0) + values.size > env.MAX_TENANT_STORAGE)
        conflict('Workspace storage limit reached.')
      const row = await current.db.attachments.create({
        ...values,
        taskId: id,
        uploadedBy: ctx.user._id,
      })
      await activity(
        current,
        item.projectId,
        'attachment.created',
        'Attached a file to #' + item.taskNumber,
        id,
      )
      return { _id: row._id, originalName: row.originalName, projectId: item.projectId }
    })
  } catch (e) {
    await storage.discard(values.storageKey)
    throw e
  }
}
async function located(ctx, id, fileId) {
  const { item, parent } = await task(ctx, id)
  const file = await ctx.db.attachments.one({ _id: fileId, taskId: id })
  if (!file || !/^[a-f0-9]{64}$/.test(file.storageKey)) missing()
  return { file, item, parent }
}
export async function download(ctx, id, fileId) {
  const { file } = await located(ctx, id, fileId)
  const bytes = await storage.read(file.storageKey).catch(() => missing())
  return { file, bytes }
}
export async function discard(ctx, id, fileId) {
  const result = await mutate(ctx, 'attachments.create', async (current) => {
    const { file, item, parent } = await located(current, id, fileId)
    editable(parent)
    if (file.uploadedBy !== ctx.user._id && current.member.role === 'Employee')
      reject(403, 'Only the uploader or a manager can remove this file.')
    await current.db.attachments.remove({ _id: fileId, taskId: id })
    await activity(
      current,
      item.projectId,
      'attachment.deleted',
      'Removed a file from #' + item.taskNumber,
      id,
    )
    return { key: file.storageKey, projectId: item.projectId }
  })
  await storage.discard(result.key)
  return result.projectId
}
