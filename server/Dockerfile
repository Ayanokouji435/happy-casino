# Build from repository root: docker build -f server/Dockerfile .
# No application secrets, endpoints, .env, seed or schema mutation at build time.
FROM node:24.21.0-bookworm-slim AS tools
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*
ENV CHECKPOINT_DISABLE=1 PRISMA_HIDE_UPDATE_MESSAGE=1
COPY package.json package-lock.json ./
COPY server/package.json ./server/package.json
COPY packages/shared/package.json ./packages/shared/package.json
COPY packages/ui/package.json ./packages/ui/package.json
COPY apps/client-app/package.json ./apps/client-app/package.json
COPY apps/owner-app/package.json ./apps/owner-app/package.json
COPY tools/node-gyp-tar ./tools/node-gyp-tar
RUN npm ci --workspace=@happy-casino/server --include-workspace-root --ignore-scripts --no-audit --no-fund
COPY server/prisma/schema.prisma server/prisma/phase2-constraints.sql ./server/prisma/
RUN node node_modules/prisma/build/index.js generate --schema server/prisma/schema.prisma
COPY server/tsconfig.json server/tsconfig.container.json server/nest-cli.json ./server/
COPY server/src ./server/src
COPY packages/shared/src ./packages/shared/src
COPY server/container ./server/container
COPY server/scripts ./server/scripts
RUN npm run build --workspace=@happy-casino/server -- --path tsconfig.container.json

FROM tools AS production-dependencies
RUN npm prune --workspace=@happy-casino/server --include-workspace-root --omit=dev --omit=peer --ignore-scripts --no-audit --no-fund \
    && node server/container/prune-runtime.cjs \
    && mkdir -p server/node_modules

FROM node:24.21.0-bookworm-slim AS runtime
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production PORT=3000 CHECKPOINT_DISABLE=1 PRISMA_HIDE_UPDATE_MESSAGE=1
COPY --from=production-dependencies --chown=node:node /app/node_modules ./node_modules
COPY --from=production-dependencies --chown=node:node /app/server/node_modules ./server/node_modules
COPY --from=tools --chown=node:node /app/server/dist ./server/dist
COPY --chown=node:node server/package.json ./server/package.json
COPY --chown=node:node server/container/runtime.cjs server/container/start.cjs server/container/health.cjs server/container/bootstrap-root.cjs ./server/container/
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=10s --start-period=15s --retries=3 CMD ["node", "server/container/health.cjs"]
ENTRYPOINT ["node", "server/container/start.cjs"]

FROM runtime AS lan
COPY --chown=node:node build/web/ ./web/
ENV HAPPY_CASINO_WEB_ROOT=/app/web

# Preserve API-only builds without generated browser assets.
FROM runtime AS default-runtime
