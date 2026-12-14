export default {
  test: {
    include: ['server/tests/**/*.test.js', 'client/src/**/*.test.jsx'],
    testTimeout: 20000,
    hookTimeout: 20000,
    coverage: { include: ['server/src/**/*.js'], exclude: ['server/src/server.js'] },
  },
}
