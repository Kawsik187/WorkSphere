export default {
  test: {
    // Keep local SMTP credentials out of test deliveries.
    env: { SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '', EMAIL_FROM: 'hello@worksphere.test' },
    include: ['server/tests/**/*.test.js', 'client/src/**/*.test.jsx'],
    testTimeout: 20000,
    hookTimeout: 20000,
    coverage: {
      include: ['server/src/**/*.js'],
      exclude: ['server/src/server.js'],
      thresholds: { statements: 85, lines: 88, functions: 85, branches: 80 },
    },
  },
}
