import { lazy, Suspense, useState } from 'react'
import { useNavigate, Link, NavLink, useLocation, useParams, Navigate } from 'react-router-dom'
import {
  Gauge,
  ShieldAlert,
  LayoutDashboard,
  Users,
  Settings2,
  UserRound,
  FolderKanban,
  Menu,
  PanelLeft,
  ChartNoAxesCombined,
  Plus,
  Building2,
  CheckSquare,
  Columns3,
  CalendarDays,
  LogOut,
} from 'lucide-react'
import { toast } from 'sonner'
import { Logo, Modal, Status } from '../../components/ui'
import { useAuth } from '../../context/Account'
import { Space, useData, useSpace, useWrite, Pending, Action, pathTo } from './context'
import { Setup, Settings, Directory, Gate, Invite } from './Forms'
import Team from './Team'
import { Project, Projects } from '../projects/Projects'
import { WorkProvider } from '../tasks/work'
import { Tools, Calendar } from '../tasks/Discovery'
import { MyTasks, Kanban } from '../tasks/Board'
import './workspace.css'
import { Notifications, Preferences } from '../intelligence/Notifications'
import { Bell, SlidersHorizontal, Workflow } from 'lucide-react'
import { CreditCard } from 'lucide-react'
import Billing, { Locked } from '../saas/Billing'
import Security from '../saas/Security'
const Automations = lazy(() => import('../intelligence/Automations'))
import '../intelligence/planning.css'
const planning = () => import('../intelligence/Planning')
const Workload = lazy(() => planning().then((m) => ({ default: m.Workload })))
const Risks = lazy(() => planning().then((m) => ({ default: m.Risks })))

const Insights = lazy(() => import('../analytics/Insights'))
function Overview() {
  return (
    <Suspense fallback={<Pending />}>
      <Insights />
    </Suspense>
  )
}
function Analytics() {
  return (
    <Suspense fallback={<Pending />}>
      <Insights report />
    </Suspense>
  )
}
function Profile() {
  const {
      space: { member: m },
      base,
    } = useSpace(),
    write = useWrite()
  return (
    <section className="panel">
      <h2>Your workspace profile</h2>
      <p className="muted">These details apply only to this organization.</p>
      <Action
        label="Save profile"
        perform={async (data) => {
          await write(
            base + '/members/me',
            {
              ...data,
              skills: data.skills
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean),
              weeklyCapacityHours: +data.weeklyCapacityHours,
              relevantExperience: data.relevantExperience === '' ? null : +data.relevantExperience,
            },
            'PATCH',
          )
          toast.success('Workspace profile updated')
        }}
      >
        <div className="pair">
          <label>
            Department
            <input name="department" defaultValue={m.department} maxLength={80} />
          </label>
          <label>
            Designation
            <input name="designation" defaultValue={m.designation} maxLength={80} />
          </label>
        </div>
        <label>
          Skills (comma separated)
          <input
            name="skills"
            defaultValue={m.skills.join(', ')}
            placeholder="React, Design, Analytics"
          />
        </label>
        <div className="pair">
          <label>
            Weekly capacity (hours)
            <input
              type="number"
              required
              min={0}
              max={168}
              name="weeklyCapacityHours"
              defaultValue={m.weeklyCapacityHours}
            />
          </label>
          <label>
            Relevant experience (years)
            <input
              name="relevantExperience"
              type="number"
              min={0}
              max={80}
              step={0.5}
              placeholder="Unknown"
              defaultValue={m.relevantExperience ?? ''}
            />
          </label>
        </div>
      </Action>
    </section>
  )
}
function Unavailable() {
  return (
    <Status title="Workspace or project unavailable">
      <p>Check your membership or choose another workspace.</p>
      <Link className="btn primary" to="/workspaces">
        All workspaces
      </Link>
    </Status>
  )
}
function Shell({ list, section, projectId }) {
  const { space, can } = useSpace(),
    navigate = useNavigate()
  const { user, signOut } = useAuth()
  const [open, toggle] = useState(false),
    [mini, setMini] = useState(() => localStorage.getItem('sidebarMini') === '1'),
    [invite, setInvite] = useState(false)
  const collapse = (next) => {
    setMini(next)
    localStorage.setItem('sidebarMini', next ? '1' : '0')
  }
  const links = [
    ['dashboard', 'Overview', LayoutDashboard, Overview, 'Work'],
    ['tasks', 'My Tasks', CheckSquare, MyTasks, 'Work'],
    ['projects', 'Projects', FolderKanban, Projects, 'Work'],
    ['board', 'Kanban Board', Columns3, Kanban, 'Work'],
    ['calendar', 'Calendar', CalendarDays, Calendar, 'Work'],
    ['workload', 'Workload', Gauge, space.features.includes('Workload') ? Workload : Locked, 'Intelligence'],
    ['team', 'Team', Users, Team, 'Workspace'],
    ['profile', 'My profile', UserRound, Profile, 'Personal'],
  ]
  if (can('analytics.read'))
    links.splice(5, 0, [
      'analytics',
      'Analytics',
      ChartNoAxesCombined,
      space.features.includes('Advanced analytics') ? Analytics : Locked,
      'Intelligence',
    ])
  if (can('risks.read'))
    links.splice(7, 0, [
      'risks',
      'Risk Center',
      ShieldAlert,
      space.features.includes('Risk detection') ? Risks : Locked,
      'Intelligence',
    ])
  if (can('billing.manage')) links.push(['billing', 'Billing', CreditCard, Billing, 'Workspace'])
  if (can('audit.read')) links.push(['security', 'Security Center', ShieldAlert, Security, 'Workspace'])
  if (can('workspace.edit')) links.push(['settings', 'Settings', Settings2, Settings, 'Workspace'])
  if (section === 'setup' && space.step < 4) return <Setup />
  if (section === 'setup' && space.step === 4) return <Navigate to={pathTo(space.slug)} replace />
  links.push(['notifications', 'Notifications', Bell, Notifications, 'Personal'])
  if (can('automations.manage'))
    links.push(['automations', 'Automations', Workflow, Automations, 'Intelligence'])
  const current =
    section === 'preferences'
      ? ['preferences', 'Preferences', SlidersHorizontal, Preferences]
      : links.find((row) => row[0] === section)
  if (!current)
    return (
      <Status
        title={
          [
            'settings',
            'setup',
            'analytics',
            'risks',
            'automations',
            'billing',
            'security',
          ].includes(section)
            ? '403 · Access denied'
            : '404 · Page not found'
        }
      >
        <Link className="btn" to={pathTo(space.slug)}>
          Workspace overview
        </Link>
      </Status>
    )
  const [, label, , Page] = current
  const navigation = (
    <>
      {space.features.includes('Branding') && space.logo ? (
        <Link
          to={pathTo(space.slug)}
          className="brandSymbol"
          style={{ borderColor: space.brandColor }}
        >
          {space.logo} · {space.name}
        </Link>
      ) : (
        <Logo />
      )}
      <div className="switch">
        <select
          aria-label="Switch workspace"
          title={space.name}
          value={space.slug}
          onChange={(e) =>
            navigate(e.target.value === '+' ? '/onboarding' : pathTo(e.target.value))
          }
        >
          {list.map((t) => (
            <option key={t.slug} value={t.slug}>
              {t.name}
            </option>
          ))}
          <option value="+">+ New workspace</option>
        </select>
      </div>
      <nav aria-label="Workspace navigation">
        {['Work', 'Intelligence', 'Workspace', 'Personal'].map((group) => {
          const items = links.filter((row) => row[4] === group)
          if (!items.length) return null
          return (
            <div className="navSection" key={group}>
              <span className="navGroup">{group}</span>
              {items.map(([page, name, Icon]) => (
                <NavLink
                  key={page}
                  title={name}
                  aria-label={name}
                  to={pathTo(space.slug, page)}
                  onClick={() => toggle(false)}
                >
                  <Icon />
                  <span>{name}</span>
                </NavLink>
              ))}
            </div>
          )
        })}
        <div className="navSection">
          <NavLink to="/workspaces" title="All workspaces">
            <Building2 />
            <span>All workspaces</span>
          </NavLink>
        </div>
      </nav>
      <button title="Log out" onClick={() => signOut().catch((e) => toast.error(e.message))}>
        <LogOut />
        <span>Log out</span>
      </button>
    </>
  )
  return (
    <div className={'account workspace ' + (mini ? 'mini' : '')}>
      <aside>{navigation}</aside>
      {open && (
        <Modal title="Workspace" description="Navigation" close={() => toggle(false)}>
          <div className="drawer">{navigation}</div>
        </Modal>
      )}
      <main>
        <header className="row">
          <button
            className="mobileOnly"
            aria-label="Open navigation"
            aria-expanded={open}
            onClick={() => toggle(true)}
          >
            <Menu />
          </button>
          <button
            className="desktopOnly"
            aria-label="Toggle sidebar"
            aria-expanded={!mini}
            onClick={() => collapse(!mini)}
          >
            <PanelLeft />
          </button>
          <Link className="truncate" to={pathTo(space.slug)}>
            {space.name}
          </Link>
          <span>/</span>
          <span className="crumb">{label}</span>
          <Tools />
          <Link to="/app" className="avatar ml-auto" aria-label="My account" title="My account">
            {user.name[0]}
          </Link>
        </header>
        <div className="content">
          <div className="spread pageTitle">
            <div>
              <h1>{section === 'dashboard' ? space.name : label}</h1>
              <p className="muted">
                {section === 'dashboard' ? space.description || space.industry : space.name}
              </p>
            </div>
            {can('members.manage') && ['dashboard', 'team'].includes(section) && (
              <button className="btn primary" onClick={() => setInvite(true)}>
                <Plus />
                Invite member
              </button>
            )}
          </div>
          {projectId ? (
            <Project id={projectId} />
          ) : (
            <Suspense fallback={<Pending />}>
              <Page />
            </Suspense>
          )}
        </div>
      </main>
      {invite && (
        <Modal title="Invite a teammate" description={space.name} close={() => setInvite(false)}>
          <Invite />
        </Modal>
      )}
    </div>
  )
}
export default function Workspace({ invitation }) {
  const { user, isPending } = useAuth(),
    { slug, section, projectId } = useParams(),
    { pathname } = useLocation()
  const valid = slug && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)
  const enabled = !!valid && !invitation,
    base = '/' + slug
  const list = useData('', !invitation && pathname !== '/onboarding')
  const details = useData(base, enabled)
  const can = (permission) => !!details.data?.permissions.includes(permission)
  const team = useData(base + '/members', enabled && can('members.read'))
  const projects = useData(base + '/projects', enabled && can('projects.read'))
  const invites = useData(base + '/invitations', enabled && can('members.manage'))
  if (isPending) return <Pending />
  if (slug && !valid) return <Unavailable />
  if (invitation || !user?.isEmailVerified) return <Gate invitation={invitation} slug={slug} />
  if (pathname === '/onboarding') return <Setup />
  const loading = (
    enabled ? [details, list, team, projects, ...(can('members.manage') ? [invites] : [])] : [list]
  ).find((q) => q.error || !q.data)
  if (loading)
    return loading.error?.status === 404 ? (
      <Unavailable />
    ) : (
      <main className="center">
        <Pending query={loading} />
        <Link to="/app">My account</Link>
      </main>
    )
  if (!slug) return <Directory list={list.data} />
  return (
    <Space.Provider
      value={{
        space: details.data,
        people: team.data,
        projects: projects.data,
        pending: invites.data,
        can,
        base,
      }}
    >
      <WorkProvider key={slug}>
        <Shell list={list.data} section={section || 'projects'} projectId={projectId} />
      </WorkProvider>
    </Space.Provider>
  )
}
