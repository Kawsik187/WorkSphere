import { reject } from '../utils/http.js'
const basic = [
  'workspace.read',
  'members.read',
  'profile.edit',
  'projects.read',
  'tasks.updateAssigned',
  'comments.create',
  'attachments.create',
  'workload.self',
]
const manager = [
  ...basic,
  'projects.manage',
  'tasks.manage',
  'workload.team',
  'analytics.read',
  'risks.read',
  'recommendations.read',
  'automations.manage',
]
const roles = {
  Employee: basic,
  Manager: manager,
  Owner: [
    ...manager,
    'workspace.edit',
    'workspace.transfer',
    'workspace.delete',
    'members.manage',
    'billing.manage',
    'audit.read',
    'export.read',
  ],
}
export const permissions = (role) => (Object.hasOwn(roles, role) ? roles[role] : [])
export function requirePermission(member, action) {
  if (!permissions(member.role).includes(action))
    reject(
      403,
      'Your workspace role does not allow this action.',
      action === 'billing.manage' ? 'BILLING_PERMISSION_REQUIRED' : 'FORBIDDEN',
    )
}
export function visibleProjects(userId) {
  return { $or: [{ visibility: 'Workspace' }, { visibility: 'Private', memberIds: userId }] }
}
