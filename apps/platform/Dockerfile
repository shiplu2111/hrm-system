FROM node:22-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
COPY apps/platform/package.json apps/platform/
COPY packages/shared-types/package.json packages/shared-types/
COPY packages/portal-ui/package.json packages/portal-ui/
COPY packages/i18n/package.json packages/i18n/

RUN npm ci --ignore-scripts

COPY packages/ packages/
COPY apps/platform apps/platform

RUN npm run build -w @hrm/shared-types || true
RUN npm run build -w @hrm/i18n || true

ENV NODE_OPTIONS="--max-old-space-size=4096"
WORKDIR /app/apps/platform

ARG VITE_APP_ENV="production"
ENV VITE_APP_ENV=${VITE_APP_ENV}
ARG VITE_API_BASE_URL="/api/v1"
ENV VITE_API_BASE_URL=${VITE_API_BASE_URL}
ARG VITE_WEBSITE_URL="https://monohr.io"
ENV VITE_WEBSITE_URL=${VITE_WEBSITE_URL}

RUN npm run build

FROM nginx:alpine AS runner
COPY --from=build /app/apps/platform/dist /usr/share/nginx/html
COPY apps/platform/nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
