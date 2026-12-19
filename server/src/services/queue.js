import Redis from 'ioredis'
import mongoose from 'mongoose'
import { Queue, Worker, UnrecoverableError } from 'bullmq'
import { z } from 'zod'
import { env, log, hash } from '../config/index.js'
import { Tenant } from '../models/index.js'
import { repository } from '../repositories/index.js'
import { refreshTenant, startJobs } from './jobs.js'
import { digests } from './notifications.js'
import { reconcile, stripe } from './billing.js'

const payload = z.strictObject({ tenantId: z.uuid() })
const warn = () => log.warn('Redis connection unavailable. Check REDIS_URL and server health.')
export async function processTenant(job) {
  const parsed = payload.safeParse(job.data)
  if (!parsed.success || !['assess', 'digest', 'reconcile'].includes(job.name))
    throw new UnrecoverableError('Invalid workspace job')
  const { tenantId } = parsed.data
  const tenant = await Tenant.findOne(
    { _id: tenantId, status: 'active' },
    'name slug timezone',
  ).lean()
  if (!tenant) return 'inactive'
  if (job.name === 'assess') await refreshTenant(tenantId)
  else if (job.name === 'reconcile') await reconcile(tenantId)
  else await digests({ tenant, db: repository(tenantId) })
  return 'processed'
}
export async function startProcessing(url = env.REDIS_URL) {
  if (!url) {
    const local = startJobs()
    return { ...local, health: async () => ({ mode: 'local', redis: 'disabled', workers: 1 }) }
  }
  const prefix = 'ws-' + hash(mongoose.connection.name).slice(0, 16)
  const connections = []
  function open(worker = false) {
    const client = new Redis(url, {
      lazyConnect: true,
      connectTimeout: 3500,
      maxRetriesPerRequest: worker ? null : 1,
      retryStrategy: (n) => Math.min(500 * n, 5000),
    })
    client.on('error', warn)
    connections.push(client)
    return client
  }
  const pub = open(),
    sub = open(),
    producer = open(),
    consumer = open(true)
  let queue, worker
  async function stop() {
    await worker?.close()
    await queue?.close()
    for (const c of connections) c.disconnect()
  }
  try {
    await Promise.all(connections.map((c) => c.connect()))
    const opts = {
      attempts: 3,
      backoff: { type: 'exponential', delay: 1000 },
      removeOnComplete: { age: 86400, count: 1000 },
      removeOnFail: { age: 604800, count: 500 },
    }
    queue = new Queue('planning', { prefix, connection: producer, defaultJobOptions: opts })
    queue.on('error', warn)
    async function sweep(job) {
      const slot = Math.floor(job.timestamp / 300000)
      for await (const t of Tenant.find({ status: 'active' }, '_id').lean().cursor()) {
        for (const name of ['assess', 'digest'])
          await queue.add(name, { tenantId: t._id }, { jobId: name + '-' + t._id + '-' + slot })
        if (stripe)
          await queue.add(
            'reconcile',
            { tenantId: t._id },
            { jobId: 'reconcile-' + t._id + '-' + Math.floor(slot / 12) },
          )
      }
    }
    worker = new Worker(
      'planning',
      (job) => (job.name === 'sweep' ? sweep(job) : processTenant(job)),
      { prefix, connection: consumer, concurrency: env.JOB_CONCURRENCY },
    )
    worker.on('error', warn)
    worker.on('failed', (job, err) =>
      log.warn(
        { job: job?.name, attempt: job?.attemptsMade, error: err.name },
        'Background job failed',
      ),
    )
    worker.on('completed', (job) => log.debug({ job: job.name }, 'Background job completed'))
    await worker.waitUntilReady()
    await queue.upsertJobScheduler(
      'workspace-sweep',
      { every: 300000 },
      { name: 'sweep', data: {}, opts },
    )
    return {
      redis: { pub, sub, prefix },
      ready: () => worker.isRunning() && connections.every((c) => c.status === 'ready'),
      queue,
      stop,
      schedule(tenantId) {
        queue
          .add(
            'assess',
            { tenantId },
            { delay: 1200, jobId: 'change-' + tenantId + '-' + Math.floor(Date.now() / 1000) },
          )
          .catch(warn)
      },
      async health() {
        const ready = connections.every((c) => c.status === 'ready')
        if (!ready) return { mode: 'BullMQ', redis: 'unavailable', workers: 0 }
        return {
          mode: 'BullMQ',
          redis: 'connected',
          workers: await queue.getWorkersCount(),
          ...(await queue.getJobCounts('waiting', 'active', 'completed', 'failed', 'delayed')),
        }
      },
    }
  } catch (error) {
    await stop()
    throw error
  }
}
