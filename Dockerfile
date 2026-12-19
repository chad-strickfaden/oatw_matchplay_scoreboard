# Multi-stage build. web01 is x86_64 (Celeron J4105), so build amd64 in CI
# rather than on the box.
FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
# better-sqlite3 ships prebuilt binaries but has no install script, so npm would
# otherwise try (and fail) to compile it with node-gyp. Use the prebuilds.
RUN npm ci --ignore-scripts
COPY . .
RUN npm run build

FROM node:22-slim AS run
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    OATW_DB_PATH=/data/oatw.db \
    OATW_MIGRATIONS=/app/drizzle
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
COPY --from=build --chown=node:node /app/drizzle ./drizzle
COPY --from=build --chown=node:node /app/node_modules/better-sqlite3/prebuilds ./node_modules/better-sqlite3/prebuilds
COPY --chown=node:node deploy/healthcheck.mjs ./healthcheck.mjs
RUN mkdir /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 3000
CMD ["node", "server.js"]
