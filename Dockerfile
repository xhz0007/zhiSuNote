# Multi-stage Dockerfile for Antigravity Notes (Enterprise Knowledge Base)
# Stage 1: Build TypeScript Backend
FROM node:22.14.0-alpine3.21 AS builder

WORKDIR /build

COPY server/package.json ./server/
WORKDIR /build/server
RUN npm install

COPY server/ ./
RUN npm run build

# Stage 2: Production Runtime
FROM node:22.14.0-alpine3.21 AS runtime

WORKDIR /app

RUN apk add --no-cache wget ca-certificates

COPY server/package.json ./
RUN npm install --omit=dev

COPY --from=builder /build/server/dist ./dist
COPY --from=builder /build/server/src/db/migrations ./dist/db/migrations
COPY --from=builder /build/server/public ./public

# Setup data storage directory
RUN mkdir -p /app/data/storage && chown -R node:node /app

USER node
EXPOSE 3000

ENV NODE_ENV=production

CMD ["node", "dist/index.js"]
