import { models } from '../models/index.js'
export function repository(tenantId) {
  if (!tenantId || typeof tenantId !== 'string') throw Error('Missing scope')
  return Object.fromEntries(
    Object.entries(models).map(([name, M]) => {
      const scope = (q) => ({ ...q, tenantId })
      return [
        name,
        {
          one: (q = {}, fields) => M.findOne(scope(q), fields).lean(),
          list: (q = {}, fields) => M.find(scope(q), fields).limit(5000).lean(),
          count: (q = {}) => M.countDocuments(scope(q)),
          create: async (data) => (await M.create(scope(data))).toObject(),
          update: (q, data, upsert = false) =>
            M.findOneAndUpdate(scope(q), data, { new: true, upsert, runValidators: true }).lean(),
          many: (q, data) => M.updateMany(scope(q), data),
          remove: (q) => M.deleteMany(scope(q)),
          aggregate: (q, stages) => M.aggregate([{ $match: scope(q) }, ...stages]),
        },
      ]
    }),
  )
}
