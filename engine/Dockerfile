FROM node:24.17.0-bookworm-slim@sha256:862263c612aa437e3037674b85419622a9d93bff80aa1eee5398dfe686375532 AS base
WORKDIR /app
COPY package.json package-lock.json ./

FROM base AS build
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY tsconfig.json ./
COPY src/ src/
RUN npm run build && npm prune --omit=dev --ignore-scripts --no-audit --no-fund --offline

FROM base AS runtime
COPY --from=build /app/node_modules/ node_modules/
COPY --from=build /app/dist/ dist/
RUN mkdir -p /ipc/edge /ipc/backend /ipc/target && chown node:node /ipc/edge /ipc/backend /ipc/target
ENV NODE_ENV=production NODE_USE_ENV_PROXY=0
USER node
CMD ["node", "dist/isolation/runner.js", "probe"]
