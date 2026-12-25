FROM node:22-slim AS build
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/console/package.json apps/console/package.json
RUN pnpm install --frozen-lockfile --filter console
COPY apps/console apps/console
RUN pnpm --filter console build

FROM caddy:2-alpine
# Alpine fixes its packages more often than Caddy publishes an image.
RUN apk upgrade --no-cache
COPY docker/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/apps/console/dist /srv
EXPOSE 8080
