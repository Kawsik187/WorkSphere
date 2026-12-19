import { models } from '../models/index.js'

// Filters and operators are server-authored. Never pass an HTTP body as an update.
function mutation(data) {
  if (!data || Array.isArray(data)) throw Error('Invalid update')
  const update = Object.keys(data).some((k) => k.startsWith('$')) ? data : { $set: data }
  for (const [op, fields] of Object.entries(update)) {
    if (
      !['$set', '$unset', '$inc', '$pull', '$addToSet'].includes(op) ||
      Object.keys(fields).some((k) => ['tenantId', '_id'].includes(k.split('.')[0]))
    )
      throw Error('Invalid update')
  }
  return update
}
export function repository(tenantId) {
  if (!tenantId || typeof tenantId !== 'string') throw Error('Missing scope')
  const scope = (q) => ({ ...q, tenantId })
  return Object.fromEntries(
    Object.entries(models).map(([name, M]) => [
      name,
      {
        one: (q = {}, fields) => M.findOne(scope(q), fields).lean().exec(),
        list: (q = {}, fields, { limit = 500, sort = { createdAt: 1, _id: 1 } } = {}) =>
          M.find(scope(q), fields)
            .sort(sort)
            .limit(Math.max(1, Math.min(5000, limit)))
            .lean()
            .exec(),
        count: (q = {}) => M.countDocuments(scope(q)).exec(),
        create: async (data) => (await M.create(scope(data))).toObject(),
        update: (q, data, upsert = false) =>
          M.findOneAndUpdate(scope(q), mutation(data), {
            returnDocument: 'after',
            upsert,
            runValidators: true,
          })
            .lean()
            .exec(),
        many: (q, data) => M.updateMany(scope(q), mutation(data), { runValidators: true }).exec(),
        remove: (q) => M.deleteMany(scope(q)).exec(),
        aggregate: (q, stages) => {
          for (const stage of stages) {
            const keys = Object.keys(stage)
            if (
              keys.length !== 1 ||
              ![
                '$match',
                '$group',
                '$project',
                '$sort',
                '$count',
                '$limit',
                '$unwind',
                '$skip',
              ].includes(keys[0])
            )
              throw Error('Unsupported aggregation stage')
          }
          return M.aggregate([{ $match: scope(q) }, ...stages]).exec()
        },
      },
    ]),
  )
}
