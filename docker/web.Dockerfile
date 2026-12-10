FROM node:22-slim AS build
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/web-frontend-ui/package.json apps/web-frontend-ui/package.json
RUN pnpm install --frozen-lockfile --filter web-frontend-ui
COPY apps/web-frontend-ui apps/web-frontend-ui
RUN pnpm --filter web-frontend-ui build

FROM caddy:2-alpine
COPY docker/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/apps/web-frontend-ui/dist /srv
EXPOSE 8080
