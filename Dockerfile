# Uma imagem só para site e API: os dois sempre andam na mesma versão (compose.prod.yaml escolhe o comando).
FROM node:22-alpine AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/contracts/package.json packages/contracts/
COPY packages/database/package.json packages/database/
COPY packages/engine/package.json packages/engine/
RUN npm ci
COPY . .
# O navegador fala só com o site; ele repassa /v1 para a API pela rede interna. O nome do contêiner é único:
# "api" poderia cair no serviço de outro projeto quando o site está numa rede compartilhada.
RUN NEXT_PUBLIC_API_URL=/ API_INTERNAL_URL=http://linesfit-api:3333 npm run build -w @linesfit/web

FROM node:22-alpine AS runtime
WORKDIR /app
# pg_dump da mesma versão do servidor (cópia do banco antes de atualizar e uma por dia)
RUN apk add --no-cache postgresql17-client
COPY package.json package-lock.json tsconfig.base.json ./
COPY apps/api/package.json apps/api/
COPY packages/contracts/package.json packages/contracts/
COPY packages/database/package.json packages/database/
COPY packages/engine/package.json packages/engine/
RUN npm ci --omit=dev -w @linesfit/api -w @linesfit/contracts -w @linesfit/database -w @linesfit/engine && npm cache clean --force
COPY apps/api/scripts apps/api/scripts
COPY apps/api/src apps/api/src
COPY packages/contracts/src packages/contracts/src
COPY packages/database/src packages/database/src
COPY packages/database/drizzle packages/database/drizzle
COPY packages/engine/src packages/engine/src
COPY --from=build /app/apps/web/.next/standalone /web
COPY --from=build /app/apps/web/.next/static /web/apps/web/.next/static
COPY --from=build /app/apps/web/public /web/apps/web/public
RUN mkdir -p /backups /updates /photos && chown node:node /backups /updates /photos
ARG APP_VERSION=dev
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 APP_VERSION=$APP_VERSION
USER node
WORKDIR /app/apps/api
CMD ["node", "--enable-source-maps", "--import", "./scripts/register.mjs", "src/main.ts"]
