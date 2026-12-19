FROM node:24-bookworm-slim AS base
WORKDIR /app
COPY package.json package-lock.json ./
COPY server/package.json server/
COPY client/package.json client/

FROM base AS build
RUN npm ci --no-audit --no-fund
COPY client/ client/
RUN npm run build

FROM caddy:2-alpine AS web
COPY Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/client/dist /srv

FROM base AS dependencies
RUN npm ci --workspace server --omit=dev --no-audit --no-fund && mkdir -p server/node_modules

FROM node:24-bookworm-slim AS api
WORKDIR /app
ENV NODE_ENV=production PORT=4100 UPLOAD_DIRECTORY=/data/uploads
COPY --from=dependencies /app/node_modules node_modules/
COPY --from=dependencies /app/server server/
COPY server/src server/src/
RUN mkdir -p /data/uploads && chown node:node /data/uploads
USER node
EXPOSE 4100
HEALTHCHECK --interval=10s --timeout=5s --start-period=30s CMD ["node","-e","fetch('http://127.0.0.1:4100/api/v1/ready').then(r=>process.exit(r.ok?0:1))"]
CMD ["node","server/src/server.js"]
