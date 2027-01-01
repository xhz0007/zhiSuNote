# Multi-stage Dockerfile for Zhisu (知序) Enterprise Knowledge Base
# Stage 1: Build the React frontend from source (web/)
FROM node:22.14.0-alpine3.21 AS web-builder

WORKDIR /build/web
COPY web/package*.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

# Stage 2: Build the TypeScript backend
FROM node:22.14.0-alpine3.21 AS server-builder

WORKDIR /build/server
COPY server/package*.json ./
RUN npm ci
COPY server/ ./
RUN npm run build

# Stage 3: Production runtime
FROM node:22.14.0-alpine3.21 AS runtime

WORKDIR /app

RUN apk add --no-cache wget ca-certificates

ENV NODE_ENV=production

COPY server/package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --from=server-builder /build/server/dist ./dist
COPY --from=server-builder /build/server/src/db/migrations ./dist/db/migrations
# Serve the freshly built frontend (same layout as server/public in the repo)
COPY --from=web-builder /build/web/dist ./public
# OpenAPI contract served at /api/openapi.yaml
COPY docs ./docs

# Setup data storage directory
RUN mkdir -p /app/data/storage && chown -R node:node /app

USER node
EXPOSE 3000

HEALTHCHECK --interval=15s --timeout=5s --start-period=15s --retries=5 \
  CMD wget -q --spider http://127.0.0.1:3000/api/health || exit 1

CMD ["node", "dist/index.js"]
