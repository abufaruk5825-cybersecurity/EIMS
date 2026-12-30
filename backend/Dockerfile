# syntax=docker/dockerfile:1
FROM node:22-alpine AS deps
WORKDIR /app
COPY package*.json prisma.config.ts ./
COPY prisma ./prisma
RUN npm ci

# Dedicated one-shot migration image containing Prisma CLI 7.10.1, config, schema & migrations.
# Used by docker-compose.prod.example.yml `migrate` service (target: migrator).
FROM deps AS migrator
WORKDIR /app
ENV NODE_ENV=production
ENV HOME=/tmp
ENV XDG_CACHE_HOME=/tmp/.cache
RUN addgroup -S eims && adduser -S eims -G eims
USER eims
CMD ["./node_modules/.bin/prisma", "migrate", "deploy"]

FROM deps AS builder
WORKDIR /app
COPY tsconfig*.json nest-cli.json ./
COPY src ./src
# @prisma/client declares prisma as peerOptional, so npm prune --omit=dev retains the CLI tree.
# Remove Prisma CLI and CLI-only packages from the runtime image while keeping @prisma/client,
# @prisma/client-runtime-utils, @prisma/adapter-pg, @prisma/driver-adapter-utils, and @prisma/debug.
RUN DATABASE_URL="postgresql://build:build@127.0.0.1:5432/build" npx prisma generate && npm run build && npm prune --omit=dev \
  && rm -rf \
    node_modules/.bin/prisma \
    node_modules/prisma \
    node_modules/@prisma/config \
    node_modules/@prisma/dev \
    node_modules/@prisma/engines \
    node_modules/@prisma/engines-version \
    node_modules/@prisma/fetch-engine \
    node_modules/@prisma/get-platform \
    node_modules/@prisma/query-plan-executor \
    node_modules/@prisma/streams-local \
    node_modules/@prisma/studio-core

# Lean production runtime image — NO Prisma CLI and NO devDependencies.
FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
RUN addgroup -S eims && adduser -S eims -G eims
COPY --from=builder /app/package*.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
RUN mkdir -p /app/uploads/products /app/uploads/private-receipts && chown -R eims:eims /app/uploads
USER eims
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/v1/health || exit 1
CMD ["node", "dist/main.js"]
