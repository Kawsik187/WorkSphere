import { Link } from 'react-router-dom'
import { useState } from 'react'
import { Eye, EyeOff, LoaderCircle, Moon, Sun, X } from 'lucide-react'
import * as Dialog from '@radix-ui/react-dialog'
import { motion } from 'framer-motion'
import { useTheme } from '../../context/Account'

export function ThemeToggle() {
  const theme = useTheme()
  if (!theme) return null
  const { mode, setMode } = theme
  const dark =
    mode === 'dark' ||
    (mode === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches)
  return (
    <button
      type="button"
      className="themeToggle"
      aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      onClick={() => setMode(dark ? 'light' : 'dark')}
    >
      {dark ? <Sun /> : <Moon />}
    </button>
  )
}

export function Logo() {
  return (
    <Link to="/" className="logo">
      <img src="/mark.svg" width="30" height="30" alt="" />
      WorkSphere
    </Link>
  )
}

export function Password({ label = 'Password', field, autoComplete = 'current-password' }) {
  const [show, toggle] = useState(false)
  return (
    <div>
      <label htmlFor={field.name}>{label}</label>
      <div className="relative">
        <input
          id={field.name}
          {...field}
          required
          type={show ? 'text' : 'password'}
          autoComplete={autoComplete}
          placeholder="Enter your password"
        />
        <button
          type="button"
          className="peek"
          aria-label={show ? 'Hide password' : 'Show password'}
          onClick={() => toggle(!show)}
        >
          {show ? <EyeOff /> : <Eye />}
        </button>
      </div>
    </div>
  )
}

export function Submit({ busy, children, className = '' }) {
  return (
    <button disabled={busy} className={`btn primary ${className}`.trim()} type="submit">
      {busy && <LoaderCircle className="animate-spin" />}
      {children}
    </button>
  )
}

export function Modal({ title, description, close, children }) {
  return (
    <Dialog.Root open onOpenChange={(open) => !open && close()}>
      <Dialog.Portal>
        <Dialog.Overlay className="veil" />
        <Dialog.Content asChild>
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.14 }}
            className="panel modal"
          >
            <Dialog.Close className="modalClose" aria-label="Close">
              <X />
            </Dialog.Close>
            <Dialog.Title className="text-lg font-semibold tracking-tight pr-8">
              {title}
            </Dialog.Title>
            {description && (
              <Dialog.Description className="muted text-sm mt-1 mb-5">
                {description}
              </Dialog.Description>
            )}
            {children}
          </motion.div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

export function ErrorMessage({ error }) {
  return error ? (
    <p role="alert" className="error">
      {Object.values(error.fields || {}).flat()[0] || error.message || String(error)}
    </p>
  ) : null
}

export function Status({ title, children }) {
  return (
    <main className="center">
      <Logo />
      <h1>{title}</h1>
      {children}
      <Link className="btn" to="/">
        Return home
      </Link>
    </main>
  )
}
