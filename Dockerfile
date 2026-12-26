# One image for running dabba locally or anywhere: build once, then migrate, seed and serve on start.
FROM node:22-slim
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm build
ENV NODE_ENV=production PORT=3000
EXPOSE 3000
# The database is set up on every start (both steps are idempotent), so `docker compose up` is all it takes.
CMD ["sh", "-c", "pnpm db:setup && pnpm start -p ${PORT}"]
