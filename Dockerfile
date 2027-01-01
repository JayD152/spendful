FROM oven/bun:1 AS builder

WORKDIR /app

# Install dependencies first for better layer caching
COPY package.json bun.lock* ./
RUN bun install --frozen-lockfile

# Build app (client + server bundles)
COPY . .
RUN bun run build


FROM oven/bun:1-slim AS runtime

WORKDIR /app

# Runtime dependencies only
COPY package.json bun.lock* ./
RUN bun install --production --frozen-lockfile

# Built output
COPY --from=builder /app/dist ./dist

# Persistent data directory for SQLite
RUN mkdir -p /app/private

ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
ENV DB_FILE=/app/private/spendful.sqlite

VOLUME ["/app/private"]

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD bun -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["bun", "run", "start"]
