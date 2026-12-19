import { env } from '../src/config/index.js'
import { smtpTransport } from '../src/services/mail.js'

if (!env.SMTP_HOST) {
  console.error('SMTP_HOST is missing. Development mail is saved in .local/mail.')
  process.exitCode = 1
} else {
  const transport = smtpTransport()
  try {
    await transport.verify()
    console.log(
      'SMTP connection verified. No message sent. Sender approval and inbox delivery remain untested.',
    )
  } catch (error) {
    console.error('SMTP check failed.', error.code, error.responseCode || '')
    if (error.code === 'EAUTH') console.error('Check the SMTP login and matching SMTP key in .env.')
    process.exitCode = 1
  } finally {
    transport.close()
  }
}
