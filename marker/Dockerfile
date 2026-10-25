# Code Lab marker. Build from the REPOSITORY ROOT so the browser's own checker files are copied in:
#   docker build -f marker/Dockerfile -t codelab-marker .
FROM node:22-bookworm-slim AS deps
WORKDIR /app
COPY marker/package.json marker/package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund

FROM node:22-bookworm-slim
# An unprivileged user with no home and no shell. (Run with `--init`, or `init: true` in compose, so a
# small init process reaps the short-lived child processes.)
RUN groupadd --system --gid 10001 marker && useradd --system --uid 10001 --gid marker --no-create-home --shell /usr/sbin/nologin marker
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY marker/package.json ./package.json
COPY marker/src ./src
# The SAME checker files the browser uses (one source of truth) and the lesson databases.
COPY frontend/src/runners/pythonEngine.js frontend/src/runners/sqlEngine.js frontend/src/runners/sqlCompare.js \
     frontend/src/runners/webDocument.js frontend/src/runners/webChecksCore.js /app/checkers/
COPY frontend/src/tasks/checkers /app/tasks
COPY frontend/src/databases /app/databases
ENV NODE_ENV=production \
    MARKER_CHECKERS_DIR=/app/checkers \
    MARKER_DATABASES_DIR=/app/databases \
    MARKER_TASKS_DIR=/app/tasks \
    MARKER_HOST=0.0.0.0 \
    MARKER_PORT=8710
# Files are root-owned and read-only for the marker user: the service cannot change its own code.
RUN chown -R root:root /app && chmod -R a-w,a+rX /app
USER 10001:10001
EXPOSE 8710
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD ["node", "-e", "fetch('http://127.0.0.1:8710/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "src/server.mjs"]
