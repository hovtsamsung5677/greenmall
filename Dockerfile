FROM node:22-alpine AS builder
WORKDIR /app
COPY package*.json ./

RUN --mount=type=cache,target=/root/.npm \
    npm ci

COPY . .

ARG VITE_API_BASE_URL
ARG VITE_SHARE_BASE_URL
ARG VITE_MODE=prod
ENV VITE_API_BASE_URL=${VITE_API_BASE_URL}
ENV VITE_SHARE_BASE_URL=${VITE_SHARE_BASE_URL}
ENV VITE_MODE=${VITE_MODE}

RUN npm run build

FROM nginx:alpine
COPY --from=builder /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80 443
CMD ["nginx", "-g", "daemon off;"]
