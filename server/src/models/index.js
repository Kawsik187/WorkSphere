import mongoose from 'mongoose'
import { randomUUID } from 'node:crypto'
import { env } from '../config/index.js'
mongoose.set('transactionAsyncLocalStorage', true)
const required = { type: String, required: true },
  unique = { ...required, unique: true },
  active = { type: String, default: 'active' }
function model(name, fields, indexes = [], tenant = true) {
  const schema = new mongoose.Schema(
    {
      _id: { type: String, default: () => randomUUID() },
      ...(tenant ? { tenantId: { ...required, immutable: true } } : {}),
      ...fields,
    },
    { timestamps: true, versionKey: false },
  )
  if (tenant) schema.index({ tenantId: 1, createdAt: -1 })
  for (const index of indexes) {
    const keys = index.replace('!', '').split(' ')
    schema.index(
      Object.fromEntries([...(tenant ? ['tenantId'] : []), ...keys].map((k) => [k, 1])),
      { unique: index.startsWith('!') },
    )
  }
  return mongoose.model(name, schema)
}
const globalModel = (n, f) => model(n, f, [], false)
export const User = globalModel('User', {
  name: required,
  email: { ...unique, lowercase: true, trim: true },
  passwordHash: required,
  avatar: String,
  bio: String,
  dateOfBirth: String,
  phone: String,
  globalRole: String,
  workspaceIds: [String],
  isEmailVerified: Boolean,
  status: active,
  preferences: Object,
  lastLoginAt: Date,
})
export const Tenant = globalModel('Tenant', {
  name: required,
  slug: unique,
  description: String,
  logo: String,
  brandColor: String,
  industry: String,
  size: String,
  ownerId: required,
  status: active,
  timezone: { type: String, default: 'Asia/Kolkata' },
  settings: Object,
  revision: { type: Number, default: 0 },
  counter: { type: Number, default: 0 },
})
export const Session = globalModel('Session', {
  userId: { ...required, index: true },
  digest: required,
  expires: { type: Date, expires: 0 },
  agent: String,
})
export const Token = globalModel('Token', {
  userId: { ...required, index: true },
  digest: unique,
  type: String,
  expires: { type: Date, expires: 0 },
})
export const Event = globalModel('Event', {
  reason: String,
  actorId: String,
  action: String,
  resourceId: String,
  severity: String,
})
export const models = {
  members: model(
    'Membership',
    {
      userId: required,
      role: { type: String, required: true, enum: ['Owner', 'Manager', 'Employee'] },
      department: String,
      designation: String,
      skills: [String],
      relevantExperience: Number,
      weeklyCapacityHours: { type: Number, default: 40 },
      status: active,
      notificationSettings: Object,
      digestDay: String,
      joinedAt: { type: Date, default: Date.now },
    },
    ['!userId', 'status role'],
  ),
  invitations: model(
    'Invitation',
    {
      email: required,
      role: String,
      invitedBy: String,
      tokenHash: required,
      expiresAt: Date,
      status: String,
    },
    ['tokenHash', 'email status'],
  ),
  billing: model(
    'Subscription',
    {
      plan: required,
      status: active,
      billingProvider: String,
      stripeCustomerId: String,
      stripeSubscriptionId: String,
      lastEventAt: Number,
      checkoutPlan: String,
      checkoutUntil: Date,
      checkoutKey: String,
      currentPeriodStart: Date,
      currentPeriodEnd: Date,
      cancelAtPeriodEnd: Boolean,
    },
    ['!tenantId'],
  ),
  audit: model(
    'AuditLog',
    {
      actorId: String,
      action: String,
      resourceType: String,
      resourceId: String,
      metadata: Object,
      severity: String,
      timestamp: { type: Date, default: Date.now },
    },
    ['actorId action', 'timestamp', 'severity timestamp', 'action timestamp'],
  ),
  projects: model(
    'Project',
    {
      name: required,
      key: required,
      description: String,
      color: String,
      icon: String,
      managerId: String,
      memberIds: [String],
      visibility: String,
      status: String,
      priority: String,
      startDate: String,
      dueDate: String,
      estimatedHours: Number,
      tags: [String],
      archivedAt: Date,
      createdBy: String,
      milestones: [Object],
    },
    ['!key', 'status', 'name'],
  ),
  tasks: model(
    'Task',
    {
      projectId: required,
      taskNumber: Number,
      title: required,
      description: String,
      assigneeId: String,
      reporterId: String,
      status: String,
      priority: String,
      startDate: String,
      dueDate: String,
      estimatedHours: Number,
      actualHours: Number,
      remainingHours: Number,
      requiredSkills: [String],
      tags: [String],
      parentTaskId: String,
      dependencyIds: [String],
      position: Number,
      commentCount: { type: Number, default: 0 },
      completedAt: Date,
      version: { type: Number, default: 0 },
    },
    [
      '!taskNumber',
      'projectId status',
      'assigneeId dueDate',
      'title',
      'projectId status position',
      'projectId dueDate',
      'projectId completedAt',
      'projectId createdAt',
      'parentTaskId',
    ],
  ),
  comments: model(
    'Comment',
    { taskId: required, authorId: String, content: required, mentions: [String], editedAt: Date },
    ['taskId'],
  ),
  attachments: model(
    'Attachment',
    {
      taskId: required,
      uploadedBy: String,
      originalName: String,
      storageKey: required,
      mimeType: String,
      size: Number,
    },
    ['taskId'],
  ),
  notifications: model(
    'Notification',
    {
      userId: required,
      type: String,
      priority: String,
      title: String,
      message: String,
      resourceId: String,
      resourceType: String,
      projectId: String,
      deduplicationKey: String,
      isRead: { type: Boolean, default: false },
      readAt: Date,
      deliverAt: Date,
      items: Number,
    },
    ['!userId deduplicationKey', 'userId isRead'],
  ),
  activity: model(
    'Activity',
    { userId: String, projectId: String, taskId: String, action: String, summary: String },
    ['projectId', 'projectId createdAt', 'userId createdAt'],
  ),
  risks: model(
    'RiskAssessment',
    {
      projectId: required,
      riskScore: Number,
      riskLevel: String,
      factors: [String],
      recommendations: [String],
      evaluatedAt: Date,
      blocked: [String],
      overdue: [String],
      urgent: [String],
      warnings: [String],
      components: Object,
      explanation: String,
      days: Number,
      hours: Number,
      capacity: Number,
      unknown: Number,
    },
    ['!projectId'],
  ),
  executions: model(
    'AutomationExecution',
    {
      ruleId: required,
      projectId: required,
      eventKey: required,
      trigger: String,
      taskId: String,
      status: String,
      message: String,
    },
    ['!ruleId eventKey', 'projectId createdAt'],
  ),
  automations: model('AutomationRule', {
    name: required,
    trigger: String,
    conditions: Object,
    actions: Object,
    enabled: Boolean,
    createdBy: String,
  }),
  receipts: model(
    'Receipt',
    {
      eventId: required,
      amount: Number,
      currency: String,
      kind: String,
      invoiceId: String,
      status: String,
      url: String,
    },
    ['!eventId'],
  ),
}
models.billing.schema.index({ stripeCustomerId: 1 }, { unique: true, sparse: true })
models.receipts.schema.index({ eventId: 1 }, { unique: true })
export const connect = async (uri = env.MONGODB_URI) => {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 })
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()))
}
export const transaction = (fn) => mongoose.connection.transaction(fn)
