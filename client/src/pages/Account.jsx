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
      dateOfBirth: user.dateOfBirth || '',
      phone: user.phone || '',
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
      const { verified } = await api('resend-verification', {})
      if (verified) {
        update(await api('me'))
        toast.success('Email already verified')
      } else
        toast.success(
          __LOCAL_MAIL__ ? 'New verification link saved in .local/mail' : 'Verification email sent',
        )
    } catch (e) {
      toast.error(e.message)
    } finally {
      setSending(false)
    }
  }

  return (
    <>
      {!user.isEmailVerified && (
        <section className="notice border border-[var(--line)]">
          <Mail />
          <div>
            <b>Verify your email</b>
            <p>Use the latest verification link for {user.email} or request a new one.</p>
            {__LOCAL_MAIL__ && <p className="font-mono text-xs">Development inbox · .local/mail</p>}
          </div>
          <button type="button" className="btn" disabled={sending} onClick={resend}>
            Resend link
          </button>
        </section>
      )}
      {user.isEmailVerified && (
        <Link className="notice workspaceEntry border border-[var(--line)]" to="/workspaces">
          <Building2 />
          <div>
            <b>Workspaces</b>
            <p>Create, open or resume setting up a workspace →</p>
          </div>
        </Link>
      )}
      <section className="panel">
        <div className="row pb-5 mb-5 border-b border-[var(--line)]">
          <span className="avatar">{user.name[0].toUpperCase()}</span>
          <div className="min-w-0">
            <h2>{user.name}</h2>
            <p className="muted">{user.email}</p>
          </div>
          {user.isEmailVerified && (
            <span
              className="ml-auto inline-flex gap-1.5 items-center text-xs font-mono px-2.5 py-1 rounded-md"
              style={{ color: 'var(--success)', background: 'var(--soft-success)' }}
            >
              <CheckCircle2 className="w-3.5 h-3.5" /> Verified
            </span>
          )}
        </div>
        <form className="mt-0" onSubmit={handleSubmit(save)}>
          <div className="pair">
            <label>
              Full name
              <input required maxLength={80} {...register('name')} />
            </label>
            <label>
              Email
              <input type="email" value={user.email} readOnly disabled />
            </label>
          </div>
          <div className="pair">
            <label>
              Date of birth
              <input
                type="date"
                max={new Date().toISOString().slice(0, 10)}
                {...register('dateOfBirth')}
              />
            </label>
            <label>
              Phone number
              <input
                type="tel"
                maxLength={30}
                placeholder="+1 555 010 2030"
                {...register('phone')}
              />
            </label>
          </div>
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
      <p className="muted mt-1">Changing your password signs you out on every device.</p>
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
      <p className="muted mt-1">Review your active sessions and sign out other devices.</p>
      {error ? (
        <div className="mt-4 flex flex-col items-start gap-3">
          <ErrorMessage error={error} />
          <button type="button" className="btn" onClick={() => refetch()}>
            Retry
          </button>
        </div>
      ) : !data ? (
        <p className="mt-4 muted" role="status">
          Loading sessions…
        </p>
      ) : (
        data.map((s) => (
          <div className="device row" key={s._id}>
            <Monitor />
            <div className="flex-1 min-w-0">
              <b>{s.current ? 'This device' : 'Other session'}</b>
              <small>{s.agent}</small>
              <small className="font-mono text-xs mt-0.5">
                Started {format(new Date(s.createdAt), 'PPp')}
              </small>
            </div>
            {!s.current && (
              <button type="button" className="btn" onClick={() => select(s._id)}>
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
          <button type="button" className="btn primary" onClick={revoke}>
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
  const { signOut, user } = useAuth()
  const navigate = useNavigate()
  const [open, toggle] = useState(false),
    [mini, setMini] = useState(() => localStorage.getItem('sidebarMini') === '1')
  const collapse = (next) => {
    setMini(next)
    localStorage.setItem('sidebarMini', next ? '1' : '0')
  }

  const navigation = (
    <>
      <Logo />
      <nav>
        {user.globalRole === 'SuperAdmin' && user.isEmailVerified && (
          <NavLink to="/admin/dashboard">
            <ShieldCheck />
            <span>Platform admin</span>
          </NavLink>
        )}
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
        type="button"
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
          <button
            type="button"
            className="mobileOnly"
            aria-label="Open navigation"
            onClick={() => toggle(true)}
          >
            <Menu />
          </button>
          <button
            type="button"
            className="desktopOnly"
            aria-label="Toggle sidebar"
            onClick={() => collapse(!mini)}
          >
            <PanelLeft />
          </button>
          <Link to="/app">Account</Link>
          <span aria-hidden="true">/</span>
          <span>{title}</span>
        </header>
        <div className="content">
          <h1 className="font-display text-[34px] font-normal tracking-tight">{title}</h1>
          <View />
        </div>
      </main>
    </div>
  )
}
