# Build stage
FROM node:22-alpine AS builder

WORKDIR /app

# Copy package files
COPY package.json yarn.lock ./

# Install dependencies
RUN yarn install --frozen-lockfile

# Install dotenvx
RUN curl -sfS https://dotenvx.sh | sh

# Copy source code
COPY . .

# Build the application
RUN BIOME_SKIP=true yarn build

# Production stage
FROM node:22-alpine

WORKDIR /app

# Install dotenvx globally
RUN yarn global add @dotenvx/dotenvx --save

# Copy package files and install dependencies
COPY package.json yarn.lock ./
RUN yarn install --frozen-lockfile --production

# Copy built application from builder stage
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/.env ./.env
COPY --from=builder /app/.env.keys ./.env.keys

# Create non-root user
RUN addgroup -g 1001 -S nodejs
RUN adduser -S govbot -u 1001
RUN chown -R govbot:nodejs /app

USER govbot

CMD ["dotenvx", "run", "--", "node", "dist/index.js"]