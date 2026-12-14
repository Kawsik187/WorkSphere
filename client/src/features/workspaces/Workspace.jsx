import { useState } from 'react'
import { useNavigate, Link, NavLink, useLocation, useParams, Navigate } from 'react-router-dom'
import {
  LayoutDashboard,
  Users,
  Settings2,
  UserRound,
  FolderKanban,
  Menu,
  PanelLeft,
  ArrowRight,
  Plus,
  Building2,
  LockKeyhole,
  CheckSquare,
  LogOut,
} from 'lucide-react'
import { toast } from 'sonner'
import { Logo, Modal, Status } from '../../components/ui'
import { useAuth } from '../../context/Account'
import { Space, useData, useSpace, useWrite, Pending, Action, pathTo } from './context'
import { Setup, Settings, Directory, Gate, ProjectList, ProjectForm, Invite } from './Forms'
import Team from './Team'
import './workspace.css'

function Overview() {
  const { space, people, can, projects } = useSpace()
  return (
    <>
      {space.step < 4 && (
        <Link className="notice" to={pathTo(space.slug, 'setup')}>
          <Building2 />
          <span className="grow">Resume setup · Step {space.step} of 3</span>
          <ArrowRight />
        </Link>
      )}
      <div className="stats">
        {[
          [Users, 'Active members', space.usage.count + ' / ' + space.usage.limit],
          [FolderKanban, 'Visible projects', projects.length],
          [LockKeyhole, 'Your role', space.member.role],
        ].map(([Icon, label, value]) => (
          <section className="panel" key={label}>
            <div className="row muted">
              <Icon />
              {label}
            </div>
            <h2>{value}</h2>
          </section>
        ))}
      </div>
      <div className="overviewGrid">
        <ProjectList />
        <section className="panel">
          <div className="spread">
            <h2>Team</h2>
            <Link className="accent" to={pathTo(space.slug, 'team')}>
              {can('members.manage') ? 'Manage' : 'View all'}
            </Link>
          </div>
          {people.slice(0, 5).map((p) => (
            <div key={p._id} className="spaceChoice">
              <span className="avatar">{p.name?.[0]}</span>
              <div>
                <b>{p.name}</b>
                <small>{p.role}</small>
              </div>
            </div>
          ))}
        </section>
      </div>
    </>
  )
}
function Project({ id }) {
  const { base, projects, can, people } = useSpace()
  const project = projects.find((p) => p._id === id)
  const tasks = useData(base + '/projects/' + id + '/tasks', !!project)
  const [edit, set] = useState(false)
  if (!project) return <Unavailable />
  return (
    <section className="panel">
      <div className="spread">
        <h2>{project.name}</h2>
        {can('projects.manage') && (
          <button className="btn" onClick={() => set(true)}>
            Manage access
          </button>
        )}
      </div>
      <p className="muted">
        {project.visibility} · {project.tags[0]}
      </p>
      <h3 className="mt-6">Project team</h3>
      <p>
        {people
          .filter((p) => project.memberIds.includes(p.userId))
          .map((p) => p.name)
          .join(', ') || 'No assigned members'}
      </p>
      <h3 className="mt-6">Tasks</h3>
      {tasks.error || !tasks.data ? (
        <Pending query={tasks} />
      ) : tasks.data.length ? (
        tasks.data.map((t) => (
          <div key={t._id} className="spaceChoice">
            <CheckSquare />
            <span className="grow">{t.title}</span>
            <small>{t.status}</small>
          </div>
        ))
      ) : (
        <p className="muted">No tasks in this project.</p>
      )}
      {edit && (
        <Modal
          title="Project access"
          description="Choose who can view this project and its tasks."
          close={() => set(false)}
        >
          <ProjectForm project={project} done={() => set(false)} />
        </Modal>
      )}
    </section>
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
              relevantExperience: +data.relevantExperience,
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
              required
              defaultValue={m.relevantExperience ?? 0}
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
    [mini, collapse] = useState(false),
    [invite, setInvite] = useState(false)
  const links = [
    ['dashboard', 'Overview', LayoutDashboard, Overview],
    ['projects', 'Projects', FolderKanban, ProjectList],
    ['team', 'Team', Users, Team],
    ['profile', 'My profile', UserRound, Profile],
  ]
  if (can('workspace.edit')) links.push(['settings', 'Settings', Settings2, Settings])
  if (section === 'setup' && space.step < 4) return <Setup />
  if (section === 'setup' && space.step === 4) return <Navigate to={pathTo(space.slug)} replace />
  const current = links.find((row) => row[0] === section)
  if (!current)
    return (
      <Status
        title={
          ['settings', 'setup'].includes(section) ? '403 · Access denied' : '404 · Page not found'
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
      <Logo />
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
      <nav>
        {links.map(([page, name, Icon]) => (
          <NavLink
            key={page}
            title={name}
            to={pathTo(space.slug, page)}
            onClick={() => toggle(false)}
          >
            <Icon />
            <span>{name}</span>
          </NavLink>
        ))}
        <NavLink to="/workspaces" title="All workspaces">
          <Building2 />
          <span>All workspaces</span>
        </NavLink>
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
          <button className="mobileOnly" aria-label="Open navigation" onClick={() => toggle(true)}>
            <Menu />
          </button>
          <button
            className="desktopOnly"
            aria-label="Toggle sidebar"
            onClick={() => collapse(!mini)}
          >
            <PanelLeft />
          </button>
          <Link className="truncate" to={pathTo(space.slug)}>
            {space.name}
          </Link>
          <span>/</span>
          {label}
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
          {projectId ? <Project id={projectId} /> : <Page />}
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
      <Shell list={list.data} section={section || 'projects'} projectId={projectId} />
    </Space.Provider>
  )
}
