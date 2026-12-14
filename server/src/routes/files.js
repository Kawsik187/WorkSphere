import multer from 'multer'
import { env } from '../config/index.js'
import { input } from '../validators/tenants.js'
import { ok } from '../utils/http.js'
import { requirePermission } from '../policies/access.js'
import * as storage from '../services/storage.js'
import { notify } from '../sockets/live.js'
const parser = multer({
  storage: multer.memoryStorage(),
  limits: { files: 1, fields: 0, fileSize: env.MAX_UPLOAD_SIZE },
}).single('file')
export function fileRoutes(router) {
  const path = '/tasks/:id/attachments'
  router.post(
    path,
    (req, res, next) => {
      requirePermission(req.workspace.member, 'attachments.create')
      parser(req, res, (err) => {
        if (err)
          return next(
            Object.assign(Error('Invalid upload or file too large.'), {
              status: 400,
              errorCode: 'UPLOAD',
            }),
          )
        next()
      })
    },
    async (req, res) => {
      const file = await storage.upload(req.workspace, input.id.parse(req.params.id), req.file)
      notify(req, 'task.updated', file.projectId)
      ok(res, file, 'Uploaded', 201)
    },
  )
  router.get(path + '/:fileId', async (req, res) => {
    const { file, bytes } = await storage.download(
      req.workspace,
      input.id.parse(req.params.id),
      input.id.parse(req.params.fileId),
    )
    res.attachment(file.originalName).type(file.mimeType).send(bytes)
  })
  router.delete(path + '/:fileId', async (req, res) => {
    input.empty.parse(req.body)
    const pid = await storage.discard(
      req.workspace,
      input.id.parse(req.params.id),
      input.id.parse(req.params.fileId),
    )
    notify(req, 'task.updated', pid)
    ok(res)
  })
}
