FROM node:22-slim@sha256:c88745c2d38bc82ba20d2bdfdb18423b1d2b8968dbcfc6dbae140044ed14b31e AS build
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/console/package.json apps/console/package.json
RUN pnpm install --frozen-lockfile --filter console
COPY apps/console apps/console
RUN pnpm --filter console build

FROM caddy:2-alpine@sha256:003a97808e781aa9f7e75cc2f43d34d461099031faf5e20faefb9f61126836f0
# Alpine fixes its packages more often than Caddy publishes an image.
RUN apk upgrade --no-cache
COPY docker/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/apps/console/dist /srv
EXPOSE 8080
