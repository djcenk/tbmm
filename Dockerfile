FROM node:22-alpine

RUN apk add --no-cache wget

WORKDIR /app

COPY package.json ./
COPY server.js ./
COPY public/ ./public/

ENV NODE_ENV=production
ENV PORT=80

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1/health || exit 1

CMD ["node", "server.js"]
