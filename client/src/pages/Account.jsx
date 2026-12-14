import { useState } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import {
  LogOut,
  Monitor,
  Building2,
  UserRound,
  ShieldCheck,
  Mail,
  Menu,
  PanelLeft,
  CheckCircle2,
} from 'lucide-react'
import { useForm } from 'react-hook-form'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { format } from 'date-fns'
import { Logo, Submit, Password, ErrorMessage, Modal } from '../components/ui'
import { api } from '../services/api'
import { useAuth, useTheme } from '../context/Account'
function Profile() {
  const { user, update } = useAuth(),
    { mode, setMode } = useTheme()
  const [error, setError] = useState(),
    [sending, setSending] = useState(false)
  const zones = ['UTC', ...Intl.supportedValuesOf('timeZone')]
  const local = Intl.DateTimeFormat().resolvedOptions().timeZone
  const {
    register,
    handleSubmit,
    formState: { isSubmitting },
  } = useForm({
    defaultValues: {
      name: user.name,
      bio: user.bio || '',
      timezone: user.preferences?.timezone || (zones.includes(local) ? local : 'UTC'),
      theme: mode,
    },
  })
  async function save(data) {
    try {
      update(await api('me', data, 'PATCH'))
      setMode(data.theme)
      setError(null)
      toast.success('Profile saved')
    } catch (e) {
      setError(e)
    }
  }
  async function resend() {
    setSending(true)
    try {
      await api('resend-verification', {})
      toast.success('Verification email sent')
    } catch (e) {
      toast.error(e.message)
    } finally {
      setSending(false)
    }
  }
  return (
    <>
      {!user.isEmailVerified && (
        <section className="notice">
          <Mail />
          <div>
            <b>Verify your email</b>
            <p>Open the link sent to {user.email}.</p>
            {__LOCAL_MAIL__ && <p>Development inbox · .local/mail</p>}
          </div>
          <button className="btn" disabled={sending} onClick={resend}>
            Resend link
          </button>
        </section>
      )}
      {user.isEmailVerified && (
        <Link className="notice workspaceEntry" to="/workspaces">
          <Building2 />
          <div>
            <b>Workspaces</b>
            <p>Create, open or resume setting up a workspace →</p>
          </div>
        </Link>
      )}
      <section className="panel">
        <div className="row">
          <span className="avatar">{user.name[0].toUpperCase()}</span>
          <div className="min-w-0">
            <h2>{user.name}</h2>
            <p className="muted">{user.email}</p>
          </div>
          {user.isEmailVerified && (
            <span className="inline-flex gap-1 items-center text-green-600">
              <CheckCircle2 /> Verified
            </span>
          )}
        </div>
        <form onSubmit={handleSubmit(save)}>
          <label>
            Full name
            <input required maxLength={80} {...register('name')} />
          </label>
          <label>
            Bio
            <textarea
              rows="3"
              placeholder="What do you work on?"
              maxLength={500}
              {...register('bio')}
            />
          </label>
          <div className="pair">
            <label>
              Timezone
              <select {...register('timezone')}>
                {zones.map((z) => (
                  <option key={z}>{z}</option>
                ))}
              </select>
            </label>
            <label>
              Appearance
              <select {...register('theme')}>
                {['system', 'light', 'dark'].map((t) => (
                  <option key={t} value={t}>
                    {t[0].toUpperCase() + t.slice(1)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <ErrorMessage error={error} />
          <div>
            <Submit busy={isSubmitting}>Save changes</Submit>
          </div>
        </form>
      </section>
    </>
  )
}
function Security() {
  const {
    register,
    handleSubmit,
    formState: { isSubmitting },
  } = useForm()
  const { clear } = useAuth()
  const [error, setError] = useState()
  async function save(data) {
    try {
      await api('change-password', data)
      clear()
      toast.success('Password changed. Please sign in again.')
    } catch (e) {
      setError(e)
    }
  }
  return (
    <section className="panel">
      <h2>Change password</h2>
      <p className="muted">Changing your password signs you out on every device.</p>
      <form onSubmit={handleSubmit(save)}>
        <Password label="Current password" field={register('currentPassword')} />
        <Password label="New password" field={register('password')} autoComplete="new-password" />
        <small>Use 10 or more characters, up to 72 bytes.</small>
        <ErrorMessage error={error} />
        <div>
          <Submit busy={isSubmitting}>Change password</Submit>
        </div>
      </form>
    </section>
  )
}
function Sessions() {
  const { user } = useAuth()
  const { data, error, refetch } = useQuery({
    queryKey: ['sessions', user._id],
    queryFn: () => api('sessions'),
  })
  const [selected, select] = useState(null)
  async function revoke() {
    try {
      await api('sessions/' + selected, {}, 'DELETE')
      await refetch()
      toast.success('Session revoked')
    } catch (e) {
      toast.error(e.message)
    } finally {
      select(null)
    }
  }
  return (
    <section className="panel">
      <h2>Signed-in devices</h2>
      <p className="muted">Review your active sessions and sign out other devices.</p>
      {error ? (
        <>
          <ErrorMessage error={error} />
          <button className="btn" onClick={() => refetch()}>
            Retry
          </button>
        </>
      ) : !data ? (
        <p role="status">Loading sessions…</p>
      ) : (
        data.map((s) => (
          <div className="device row" key={s._id}>
            <Monitor />
            <div className="flex-1">
              <b>{s.current ? 'This device' : 'Other session'}</b>
              <small>{s.agent}</small>
              <small>Started {format(new Date(s.createdAt), 'PPp')}</small>
            </div>
            {!s.current && (
              <button className="btn" onClick={() => select(s._id)}>
                Revoke
              </button>
            )}
          </div>
        ))
      )}
      {selected && (
        <Modal
          title="Revoke session?"
          description="This device will need to sign in again."
          close={() => select(null)}
        >
          <button className="btn primary" onClick={revoke}>
            Confirm revocation
          </button>
        </Modal>
      )}
    </section>
  )
}
const sections = [
  ['/app', 'Profile', UserRound, Profile],
  ['/app/security', 'Security', ShieldCheck, Security],
  ['/app/sessions', 'Sessions', Monitor, Sessions],
]
export default function Account() {
  const { pathname } = useLocation()
  const [, title, , View] =
    sections.find(([path]) => path === pathname.replace(/\/$/, '')) || sections[0]
  const { signOut } = useAuth()
  const navigate = useNavigate()
  const [open, toggle] = useState(false),
    [mini, collapse] = useState(false)
  const navigation = (
    <>
      <Logo />
      <nav>
        <NavLink title="Workspaces" to="/workspaces">
          <Building2 />
          <span>Workspaces</span>
        </NavLink>
        {sections.map(([path, name, Icon]) => (
          <NavLink end key={name} to={path} title={name} onClick={() => toggle(false)}>
            <Icon />
            <span>{name}</span>
          </NavLink>
        ))}
      </nav>
      <button
        title="Log out"
        onClick={async () => {
          try {
            await signOut()
            navigate('/login')
          } catch (e) {
            toast.error(e.message)
          }
        }}
      >
        <LogOut />
        <span>Log out</span>
      </button>
    </>
  )
  return (
    <div className={'account ' + (mini ? 'mini' : '')}>
      <aside>{navigation}</aside>
      {open && (
        <Modal title="Account" description="Account navigation" close={() => toggle(false)}>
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
          <Link to="/app">Account</Link> / {title}
        </header>
        <div className="content">
          <h1>{title}</h1>
          <View />
        </div>
      </main>
    </div>
  )
}
