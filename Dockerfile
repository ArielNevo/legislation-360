# Production runtime (scaffold, NOT verified on Cloud Run). Build: docker build -t legislation-360 .
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY . .
RUN VITE_RUNTIME=http npm run build && npm run build:server

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=8080 STATIC_DIR=/app/dist DATA_FILE=/data/l360.json
COPY --from=build /app/dist ./dist
COPY --from=build /app/server/dist/main.mjs ./main.mjs
USER node
EXPOSE 8080
CMD ["node", "main.mjs"]
