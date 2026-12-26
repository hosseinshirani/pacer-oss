# Stage 1: Build React + TypeScript + Tailwind SPA
FROM node:20-alpine AS builder

WORKDIR /app

ENV NODE_OPTIONS="--dns-result-order=ipv4first"

COPY package.json ./
RUN npm config set registry https://registry.npmjs.org/ \
 && npm config set fetch-retries 5 \
 && npm config set fetch-retry-mintimeout 20000 \
 && npm install --no-audit --no-fund && npm install --no-save --no-audit --no-fund @rollup/rollup-linux-x64-musl

COPY . .
RUN npm run build

# Stage 2: Serve SPA with Nginx + proxy /api/* to FastAPI backend
FROM nginx:1.27-alpine

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/dist /usr/share/nginx/html

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
