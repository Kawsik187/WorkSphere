import { Link } from 'react-router-dom'
import { useState } from 'react'
import { Eye, EyeOff, LoaderCircle, X } from 'lucide-react'
import * as Dialog from '@radix-ui/react-dialog'
import { motion } from 'framer-motion'
export function Logo() {
  return (
    <Link to="/" className="logo">
      <img src="/mark.svg" width="34" height="34" alt="" />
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
export function Submit({ busy, children }) {
  return (
    <button disabled={busy} className="btn primary" type="submit">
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
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18 }}
            className="panel modal"
          >
            <Dialog.Close className="absolute top-4 right-4" aria-label="Close">
              <X />
            </Dialog.Close>
            <Dialog.Title className="text-xl font-bold">{title}</Dialog.Title>
            <Dialog.Description className="muted text-sm mb-5">{description}</Dialog.Description>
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
