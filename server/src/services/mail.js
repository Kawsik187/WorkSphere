import nodemailer from 'nodemailer'
import { mkdir, writeFile } from 'node:fs/promises'
import { env, prod, hash, log } from '../config/index.js'
export function smtpTransport() {
  if (!env.SMTP_HOST) throw Error('SMTP is not configured')
  const port = Number(env.SMTP_PORT || 587)
  return nodemailer.createTransport({
    host: env.SMTP_HOST,
    port,
    secure: port === 465,
    requireTLS: port !== 465 && (prod || !!env.SMTP_USER),
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
  })
}
export async function mail(to, subject, text) {
  const id = hash(to + subject + text)
  if (!env.SMTP_HOST && !prod) {
    await mkdir('.local/mail', { recursive: true })
    return writeFile('.local/mail/' + id + '.txt', [to, subject, text].join('\n'))
  }
  const transport = smtpTransport()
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
    } catch (error) {
      if (error.code === 'EAUTH' || error.responseCode >= 500 || i === 2) {
        log.error({ code: error.code, status: error.responseCode }, 'Email delivery failed')
        return false
      }
      await new Promise((r) => setTimeout(r, 500 * 2 ** i))
    }
}
