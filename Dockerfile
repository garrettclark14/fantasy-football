# RedZone: one container with the Node server and the built site.
# Build:  docker build -t redzone .
# Run:    docker run -p 8787:8787 -e ADMIN_TOKEN=change-me -e ESPN_LEAGUE_URL="<league link>" -v redzone-data:/app/data/runtime redzone
FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npx vite build

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8787
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm install -g tsx@4.23.15
COPY --from=build /app/dist ./dist
COPY src ./src
COPY data/fixtures ./data/fixtures
# League settings written by "npm run setup" (optional: ESPN_LEAGUE_URL works too).
COPY tsconfig.json redzone.config.jso[n] ./
RUN mkdir -p data/runtime
VOLUME /app/data/runtime
EXPOSE 8787
CMD ["tsx", "src/server/main.ts"]
