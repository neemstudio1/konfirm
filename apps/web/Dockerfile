FROM node:22-slim AS dependances
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .

FROM dependances AS dev
CMD ["npx", "vite"]

FROM dependances AS construction
ARG VITE_API_URL VITE_SUPABASE_URL VITE_SUPABASE_CLE_PUBLIQUE VITE_SENTRY_DSN
RUN npm run build

FROM nginxinc/nginx-unprivileged:1.29-alpine AS prod
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=construction /app/dist /usr/share/nginx/html
