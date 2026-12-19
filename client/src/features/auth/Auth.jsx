import { useState } from 'react'
import { Link, useNavigate, Navigate, useLocation } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { motion } from 'framer-motion'
import { ArrowLeft, ArrowRight, MailCheck } from 'lucide-react'
import { Logo, Password, Submit, ErrorMessage } from '../../components/ui'
import { useAuth } from '../../context/Account'
import { api } from '../../services/api'

const pages = {
  login: ['Welcome back', 'Sign in to your WorkSphere account.', 'Log in'],
  register: ['Create your account', 'Start free. No credit card required.', 'Create account'],
  'verify-email': [
    'Verify your email',
    'Confirm the email address for your account.',
    'Verify email',
    'Your email is verified.',
  ],
  'forgot-password': [
    'Forgot your password?',
    'Enter your email to get a password reset link.',
    'Send reset link',
    'If an account exists, check your inbox for a reset link.',
  ],
  'reset-password': [
    'Set a new password',
    'Choose a password to secure your account.',
    'Reset password',
    'Password updated. Sign in with your new password.',
  ],
}

export default function Auth({ action }) {
  const [title, description, cta, success] = pages[action]
  const login = action === 'login',
    signup = action === 'register',
    reset = action === 'reset-password',
    verify = action === 'verify-email'
  const {
    register,
    handleSubmit,
    formState: { isSubmitting },
  } = useForm()
  const [error, setError] = useState(),
    [done, finish] = useState(false)
  const { user, signIn, update, clear, isPending } = useAuth()
  const navigate = useNavigate()
  const { hash } = useLocation()
  const invite = /^#invite\/[a-z0-9-]+\/[a-f0-9]{64}$/.test(hash) ? hash : ''
  const destination = invite
    ? '/' + invite.slice(1).replace(/\/([a-f0-9]{64})$/, '#$1')
    : signup
      ? '/onboarding'
      : '/app'
  if (user && (login || signup)) return <Navigate to={destination} replace />

  async function submit(fields) {
    setError(null)
    try {
      if (fields.email && !z.email().safeParse(fields.email.trim()).success)
        throw Error('Enter a valid email address.')
      if (signup && fields.name.trim().length < 2)
        throw Error('Enter at least two characters for your name.')
      if (
        (reset || signup) &&
        (fields.password.length < 10 || new TextEncoder().encode(fields.password).length > 72)
      )
        throw Error('Use at least 10 characters and at most 72 bytes.')
      if (reset || verify) fields.token = location.hash.slice(1)
      const data = await api(action, fields)
      if (login || signup) {
        signIn(data)
        navigate(destination, {
          replace: true,
          state: { deliveryFailed: data.verificationSent === false },
        })
        return
      }
      if (reset) clear()
      if (verify && user) update(await api('me'))
      history.replaceState(null, '', location.pathname)
      finish(true)
    } catch (e) {
      setError(e)
    }
  }

  return (
    <main className="authPage">
      <Logo />
      <motion.section
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18 }}
        className="panel authCard"
      >
        {done ? (
          <div className="flex flex-col items-start gap-3">
            <MailCheck className="accent" />
            <h1 className="font-display text-[30px] font-normal leading-tight">{success}</h1>
            <Link className="btn primary w-full mt-2" to={user ? '/app' : '/login'}>
              {user ? 'Open account' : 'Back to login'}
            </Link>
          </div>
        ) : (
          <>
            <h1 className="font-display text-[32px] font-normal leading-tight mb-1.5">{title}</h1>
            <p className="muted text-sm">{description}</p>
            <form onSubmit={handleSubmit(submit)}>
              {signup && (
                <label>
                  Full name
                  <input
                    autoComplete="name"
                    {...register('name')}
                    placeholder="Your full name"
                    maxLength={80}
                    required
                  />
                </label>
              )}
              {!verify && !reset && (
                <label>
                  Email address
                  <input
                    autoComplete="email"
                    {...register('email')}
                    type="email"
                    placeholder="you@company.com"
                    required
                  />
                </label>
              )}
              {(login || signup || reset) && (
                <Password
                  field={register('password')}
                  autoComplete={login ? 'current-password' : 'new-password'}
                />
              )}
              {(signup || reset) && <small>Use 10 or more characters, up to 72 bytes.</small>}
              {login && (
                <Link className="text-sm accent self-end" to="/forgot-password">
                  Forgot password?
                </Link>
              )}
              <ErrorMessage error={error} />
              <Submit busy={isSubmitting || isPending}>
                {cta}
                <ArrowRight />
              </Submit>
            </form>
            <div className="mt-5 pt-4 border-t border-[var(--line)]">
              {login || signup ? (
                <p className="text-center text-sm muted">
                  {login ? 'New to WorkSphere?' : 'Already have an account?'}{' '}
                  <Link className="accent" to={(login ? '/register' : '/login') + invite}>
                    {login ? 'Start free' : 'Log in'}
                  </Link>
                </p>
              ) : (
                <Link
                  className="inline-flex gap-2 items-center text-sm accent"
                  to={reset ? '/forgot-password' : '/login'}
                >
                  <ArrowLeft />
                  {reset ? 'Request another link' : 'Back to login'}
                </Link>
              )}
            </div>
          </>
        )}
        {__LOCAL_MAIL__ && !login && (
          <small className="font-mono text-xs mt-4">
            Development mail is saved in .local/mail on the server.
          </small>
        )}
      </motion.section>
    </main>
  )
}
