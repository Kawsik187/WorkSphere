import { useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { toast } from 'sonner'
import { ArrowRight, Check, Building2, Plus, FolderKanban } from 'lucide-react'
import { Logo, Modal } from '../../components/ui'
import { useAuth } from '../../context/Account'
import { api } from '../../services/api'
import { Action, useSpace, useWrite, pathTo } from './context'

export function Gate({ invitation, slug }) {
  const { user, signOut, update } = useAuth(),
    navigate = useNavigate(),
    write = useWrite()
  const token = location.hash.slice(1)
  const fragment = '#invite/' + slug + '/' + token
  return (
    <main className="authPage">
      <Logo />
      <section className="panel authCard">
        <h1>
          {!user
            ? 'Join a workspace'
            : !user.isEmailVerified
              ? 'Verify your email'
              : 'Accept invitation'}
        </h1>
        {!user ? (
          <>
            <p className="muted">Use the email address that received this invitation.</p>
            <Link className="btn primary" to={'/login' + fragment}>
              Log in
            </Link>{' '}
            <Link className="btn" to={'/register' + fragment}>
              Create account
            </Link>
          </>
        ) : !user.isEmailVerified ? (
          <>
            <p>Open the verification email for {user.email}, then return here.</p>
            {__LOCAL_MAIL__ && <small>Development inbox · .local/mail</small>}
            <Action
              label="Continue after verification"
              perform={async () => {
                const fresh = await api('me')
                if (!fresh.isEmailVerified) throw Error('Email verification is still pending.')
                update(fresh)
              }}
            />
            <Link className="btn" to="/app">
              Account & resend link
            </Link>
          </>
        ) : (
          invitation && (
            <>
              <p>
                Join <b>{slug}</b> with {user.email}?
              </p>
              <Action
                label="Join workspace"
                perform={async () => {
                  await write('/' + slug + '/invitations/accept', { token })
                  navigate(pathTo(slug), { replace: true })
                }}
              />
              <button
                className="accent mt-5"
                onClick={() => signOut().catch((e) => toast.error(e.message))}
              >
                Use another account
              </button>
            </>
          )
        )}
      </section>
    </main>
  )
}
function OrganizationFields({ tenant = {} }) {
  const [slug, setSlug] = useState(''),
    [manual, mark] = useState(false)
  return (
    <>
      <label>
        Organization name
        <input
          name="name"
          required
          minLength={2}
          maxLength={80}
          placeholder="Acme Studio"
          defaultValue={tenant.name}
          onChange={(e) => {
            if (!manual)
              setSlug(
                e.target.value
                  .toLowerCase()
                  .replace(/[^a-z0-9]+/g, '-')
                  .slice(0, 50)
                  .replace(/^-|-$/g, ''),
              )
          }}
        />
      </label>
      {!tenant.slug && (
        <label>
          Workspace address
          <input
            name="slug"
            required
            minLength={2}
            maxLength={50}
            pattern="[a-z0-9]+(\-[a-z0-9]+)*"
            value={slug}
            onChange={(e) => {
              mark(true)
              setSlug(e.target.value)
            }}
          />
          <small className="mt-2">
            {location.host}/app/{slug || 'your-team'}/dashboard
          </small>
        </label>
      )}
      <div className="pair">
        <label>
          Industry
          <input
            name="industry"
            placeholder="Technology"
            defaultValue={tenant.industry}
            maxLength={80}
          />
        </label>
        <label>
          Organization size
          <select name="size" defaultValue={tenant.size || '1–5'}>
            {['1–5', '6–20', '21–50', '51–200', '201+'].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
      </div>
      {tenant.slug && (
        <label>
          Description
          <textarea name="description" maxLength={500} defaultValue={tenant.description} />
        </label>
      )}
      <label>
        Time zone
        <select
          name="timezone"
          defaultValue={tenant.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone}
        >
          {[
            ...new Set([
              'UTC',
              'Asia/Kolkata',
              Intl.DateTimeFormat().resolvedOptions().timeZone,
              ...Intl.supportedValuesOf('timeZone'),
            ]),
          ].map((zone) => (
            <option key={zone}>{zone}</option>
          ))}
        </select>
      </label>
    </>
  )
}
export function Directory({ list }) {
  return (
    <main className="spaceDirectory">
      <header>
        <Logo />
        <Link to="/app" className="btn">
          My account
        </Link>
      </header>
      <section>
        <div className="spread">
          <h1>Workspaces</h1>
          <Link className="btn primary" to="/onboarding">
            <Plus />
            New workspace
          </Link>
        </div>
        {!list.length && (
          <div className="panel empty">
            <Building2 />
            <h2>Create your first workspace</h2>
            <p>Give your team a shared place for projects and members.</p>
            <Link className="btn primary" to="/onboarding">
              Get started <ArrowRight />
            </Link>
          </div>
        )}
        {list.map((t) => (
          <Link className="panel spaceChoice" key={t._id} to={pathTo(t.slug)}>
            <span className="avatar">{t.name[0].toUpperCase()}</span>
            <div className="grow min-w-0">
              <h2>{t.name}</h2>
              <small>/{t.slug}</small>
            </div>
            <span className="role">{t.role}</span>
            <ArrowRight />
          </Link>
        ))}
      </section>
    </main>
  )
}
export function Invite() {
  const { base } = useSpace(),
    write = useWrite()
  const [count, setCount] = useState(0)
  return (
    <Action
      key={count}
      label="Send invitation"
      perform={async (data) => {
        await write(base + '/invitations', data)
        setCount(count + 1)
        toast.success('Invitation sent')
      }}
    >
      <label>
        Email address
        <input type="email" name="email" required placeholder="colleague@company.com" />
      </label>
      <label>
        Workspace role
        <select name="role">
          <option>Employee</option>
          <option value="Manager">Project manager</option>
        </select>
      </label>
      <small>
        Invitations expire after seven days.{' '}
        {__LOCAL_MAIL__ ? 'Development mail is in .local/mail.' : ''}
      </small>
    </Action>
  )
}
export function ProjectForm({ done, project }) {
  const { base, people, space } = useSpace(),
    write = useWrite()
  const [visibility, set] = useState(project?.visibility || 'Workspace')
  return (
    <Action
      label={project ? 'Save access' : 'Create project'}
      perform={async ({ name, template }, form) => {
        await write(
          base + '/projects' + (project ? '/' + project._id + '/access' : ''),
          { name, template, visibility, memberIds: form.getAll('memberIds') },
          project ? 'PATCH' : 'POST',
        )
        toast.success(project ? 'Access updated' : 'Project created')
        done()
      }}
    >
      {!project && (
        <>
          <label>
            Project name
            <input
              name="name"
              required
              minLength={2}
              maxLength={80}
              placeholder="Website redesign"
            />
          </label>
          <label>
            Project template
            <select name="template">
              {[
                'Blank project',
                'Software development',
                'Bug tracking',
                'Marketing campaign',
                'College project',
                'Startup operations',
              ].map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
        </>
      )}
      <label>
        Visibility
        <select value={visibility} onChange={(e) => set(e.target.value)}>
          <option value="Workspace">All workspace members</option>
          <option value="Private">Private · selected members</option>
        </select>
      </label>
      <fieldset>
        <legend>Project team</legend>
        <small>You and the project manager stay on the team.</small>
        {people
          .filter((p) => ![space.member.userId, project?.managerId].includes(p.userId))
          .map((p) => (
            <label key={p._id} className="checkMember">
              <input
                type="checkbox"
                name="memberIds"
                value={p.userId}
                defaultChecked={project?.memberIds.includes(p.userId)}
              />
              {p.name}
            </label>
          ))}
      </fieldset>
    </Action>
  )
}
export function Setup() {
  const { space, base, pending = [] } = useSpace() || {}
  const step = space?.step || 1,
    navigate = useNavigate(),
    write = useWrite()
  const finish = () => navigate(pathTo(space.slug), { replace: true })
  const advance = async () => {
    await write(base + '/onboarding', { step: step + 1 }, 'PATCH')
    if (step === 3) finish()
  }
  return (
    <main className="setup">
      <Logo />
      <section className="panel">
        <div className="steps">
          {['Workspace', 'Invite team', 'First project'].map((label, i) => (
            <span key={label} className={i < step ? 'current' : ''}>
              <b>{i + 1 < step ? <Check /> : i + 1}</b>
              {label}
            </span>
          ))}
        </div>
        <h1>
          {['Create your workspace', 'Invite your team', 'Start your first project'][step - 1]}
        </h1>
        <p className="muted">
          {
            [
              'Choose a name and address for your organization.',
              'Send one invitation at a time or add teammates later.',
              'Choose a template to add starter tasks, or start with a blank project.',
            ][step - 1]
          }
        </p>
        {step === 1 ? (
          <Action
            label="Create workspace"
            perform={async (data) => {
              const created = await write('', data)
              navigate(pathTo(created.slug, 'setup'), { replace: true })
            }}
          >
            <OrganizationFields />
          </Action>
        ) : step === 2 ? (
          <>
            <Invite />
            {pending.map((i) => (
              <small key={i._id} className="mt-2">
                {i.email} · {i.role}
              </small>
            ))}
            <Action label={pending.length ? 'Continue' : 'Skip for now'} perform={advance} />
          </>
        ) : (
          <>
            <ProjectForm done={finish} />
            <Action label="Skip for now" perform={advance} />
          </>
        )}
      </section>
      <Link className="muted" to="/workspaces">
        {step === 1 ? 'All workspaces' : 'Save and exit'}
      </Link>
    </main>
  )
}
export function Settings() {
  const { space, people, base } = useSpace(),
    write = useWrite(),
    navigate = useNavigate()
  const [mode, set] = useState(null)
  const others = people.filter((p) => p.role !== 'Owner')
  return (
    <>
      <section className="panel">
        <h2>Organization details</h2>
        <Action
          label="Save changes"
          perform={async (data) => {
            await write(base, data, 'PATCH')
            toast.success('Workspace updated')
          }}
        >
          <OrganizationFields tenant={space} />
        </Action>
      </section>
      <section className="panel mt-5">
        <h2>Ownership and deletion</h2>
        <p className="muted">Confirm with your current password.</p>
        <div className="spread mt-4">
          {others.length > 0 && (
            <button className="btn" onClick={() => set('transfer')}>
              Transfer ownership
            </button>
          )}
          <button className="btn danger" onClick={() => set('delete')}>
            Delete workspace
          </button>
        </div>
      </section>
      {mode && (
        <Modal
          close={() => set(null)}
          title={mode === 'transfer' ? 'Transfer ownership?' : 'Delete workspace?'}
          description={
            mode === 'transfer'
              ? 'You will become a manager. All pending invitations will be cancelled.'
              : 'All members will lose access. Data will be retained and the address reserved.'
          }
        >
          <Action
            danger
            label="Confirm"
            perform={async (data) => {
              if (mode === 'transfer') await write(base + '/transfer', data)
              else await write(base, data, 'DELETE')
              navigate('/workspaces', { replace: true })
              toast.success('Workspace updated')
            }}
          >
            {mode === 'transfer' && (
              <label>
                New owner
                <select name="memberId">
                  {others.map((p) => (
                    <option key={p._id} value={p._id}>
                      {p.name} · {p.email}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              Current password
              <input required name="password" type="password" autoComplete="current-password" />
            </label>
          </Action>
        </Modal>
      )}
    </>
  )
}
export function ProjectList() {
  const { projects, base, can } = useSpace()
  const [add, set] = useState(false)
  const navigate = useNavigate()
  return (
    <section className="panel">
      <div className="spread">
        <h2>Projects</h2>
        {can('projects.manage') && (
          <button className="btn" onClick={() => set(true)}>
            <Plus />
            New project
          </button>
        )}
      </div>
      {!projects.length ? (
        <p className="muted mt-6">No projects available yet.</p>
      ) : (
        projects.map((p) => (
          <button
            className="spaceChoice projectLink"
            key={p._id}
            onClick={() => navigate('/app' + base + '/projects/' + p._id)}
          >
            <FolderKanban />
            <div className="grow">
              <b>{p.name}</b>
              <small>
                {p.tags[0]} · {p.visibility}
              </small>
            </div>
            <ArrowRight />
          </button>
        ))
      )}
      {add && (
        <Modal
          close={() => set(false)}
          title="Create a project"
          description="Choose who can see this project."
        >
          <ProjectForm done={() => set(false)} />
        </Modal>
      )}
    </section>
  )
}
