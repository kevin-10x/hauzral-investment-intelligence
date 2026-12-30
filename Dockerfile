FROM node:24-bookworm-slim AS build
WORKDIR /app
RUN npm install --global bun@1.5.0 --no-audit --no-fund
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY . .
RUN bun run build

FROM node:24-bookworm-slim
WORKDIR /app
RUN npm install --global bun@1.5.0 --no-audit --no-fund
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production
COPY --from=build /app/dist ./dist
COPY server.ts server-auth.ts ./
ENV NODE_ENV=production
USER node
EXPOSE 3000
HEALTHCHECK CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/health').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"
CMD ["node","server.ts"]
