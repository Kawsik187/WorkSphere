import nodemailer from 'nodemailer'
import { mkdir, writeFile } from 'node:fs/promises'
import { env, prod, hash, log } from '../config/index.js'
export async function mail(to, subject, text) {
  const id = hash(to + subject + text)
  if (!env.SMTP_HOST && !prod) {
    await mkdir('.local/mail', { recursive: true })
    return writeFile('.local/mail/' + id + '.txt', [to, subject, text].join('\n'))
  }
  const transport = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: Number(env.SMTP_PORT || 587),
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
  })
  for (let i = 0; i < 3; i++)
    try {
      await transport.sendMail({
        to,
        from: env.EMAIL_FROM || 'hello@worksphere.test',
        subject,
        text,
        messageId: id + '@worksphere.test',
      })
      return
    } catch {
      await new Promise((r) => setTimeout(r, 500 * 2 ** i))
    }
  log.error('Email delivery failed')
  return false
}
