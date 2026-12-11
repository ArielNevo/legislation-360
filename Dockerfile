# Production runtime (scaffold, NOT verified on Cloud Run). Build: docker build -t legislation-360 .
# SEC (F12): before an accredited build, pin both base images by digest from the ministry's internal registry,
# e.g. FROM <registry>/node:22-alpine@sha256:<digest>  (a tag can be re-pointed; a digest cannot).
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
RUN mkdir -p /data && chown node:node /data
VOLUME ["/data"]
USER node
EXPOSE 8080
CMD ["node", "main.mjs"]
