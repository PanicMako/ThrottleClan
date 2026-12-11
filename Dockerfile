# Convoy website + crew-ride server in one container.
#   docker build -t convoy . && docker run -p 8080:8080 convoy
FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY . .
RUN npx vite build && node scripts/build-node.mjs

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production PORT=8080
COPY --from=build /app/dist ./dist
COPY --from=build /app/dist-server/server.cjs ./dist-server/server.cjs
EXPOSE 8080
USER node
CMD ["node", "dist-server/server.cjs"]
