FROM node:20-alpine AS deps

RUN apk add --no-cache libc6-compat openssl

WORKDIR /app

COPY package.json package-lock.json ./

RUN npm ci


FROM node:20-alpine AS builder

RUN apk add --no-cache libc6-compat openssl

WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY . .

RUN mkdir -p public/uploads/greenery
ENV DATABASE_URL="postgresql://placeholder:placeholder@localhost:5432/placeholder"
RUN npx prisma generate
RUN npm run build


FROM node:20-alpine AS runner

LABEL org.opencontainers.image.source="https://github.com/healthrytixtech/Fixmumbai"

RUN apk add --no-cache libc6-compat openssl

WORKDIR /app

ENV NODE_ENV=production

COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/.next ./.next
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/prisma ./prisma-image
COPY --from=builder /app/scripts ./scripts
COPY --from=builder /app/next.config.js ./next.config.js
# Reference data (wards, constituencies, categories) read by scripts/seed-reference.mjs.
COPY --from=builder /app/src/data ./src/data

# public/ holds static assets and the uploads tree written at runtime by
# /api/vegetation/photos. Omitting it previously 404'd every uploaded image.
COPY --from=builder /app/public ./public

# The photo API writes into public/uploads/greenery at runtime. Create the
# directory up front so a read-only or fresh container does not fail.
RUN mkdir -p /app/public/uploads/greenery

EXPOSE 3000

# Startup: sync schema, add any missing reference data (insert-only, never overwrites; a failure
# is logged but does not stop the app), then serve.
CMD ["sh", "-c", "npx prisma db push --schema /app/prisma-image/schema.prisma --skip-generate && (node scripts/seed-reference.mjs || echo '[seed-reference] failed; continuing without it') && npm start"]
