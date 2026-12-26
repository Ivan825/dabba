# One image for running dabba locally or anywhere: build once, then migrate, seed and serve on start.
FROM node:22-slim
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
# The build reads the catalogue, so it runs against a throwaway embedded Postgres (PGlite), migrated and
# seeded inside this step; the running container uses the real database from DATABASE_URL.
RUN DATABASE_URL=pglite:/tmp/build-db sh -c "pnpm exec tsx scripts/migrate.ts && pnpm exec tsx scripts/seed.ts && pnpm build" && rm -rf /tmp/build-db
ENV NODE_ENV=production PORT=3000
EXPOSE 3000
# The database is set up on every start (both steps are idempotent), so `docker compose up` is all it takes.
CMD ["sh", "-c", "pnpm db:setup && pnpm start -p ${PORT}"]
