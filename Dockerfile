
# Stage 1: dependencies
FROM node:22-bookworm-slim AS deps

WORKDIR /app

# Root dependencies
COPY package.json package-lock.json ./
RUN npm ci

# Web dependencies
COPY web/package.json web/package-lock.json ./web/
WORKDIR /app/web
RUN npm ci

# Stage 2: build
FROM node:22-bookworm-slim AS builder

WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/web/node_modules ./web/node_modules

COPY prisma ./prisma
COPY prisma.config.ts ./
COPY package.json package-lock.json ./

# Generate Prisma Client
RUN DATABASE_URL="postgresql://movieshelf:build@localhost:5432/movieshelf" npx prisma generate

# Make the generated Prisma Client available to the web package
RUN mkdir -p web/node_modules/.prisma \
    && cp -a node_modules/.prisma/client web/node_modules/.prisma/

COPY web ./web

WORKDIR /app/web

ENV NEXT_TELEMETRY_DISABLED=1

RUN npm run build

# Stage 3: production
FROM node:22-bookworm-slim AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

COPY --from=builder /app/web/.next/standalone ./
COPY --from=builder /app/web/.next/static ./web/.next/static
COPY --from=builder /app/web/public ./web/public

EXPOSE 3000

CMD ["node", "web/server.js"]
