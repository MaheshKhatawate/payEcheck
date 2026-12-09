FROM node:22-bookworm-slim
WORKDIR /app
ENV HOST=0.0.0.0
RUN apt-get update && apt-get install -y --no-install-recommends openssl python3 && rm -rf /var/lib/apt/lists/*
COPY package*.json ./
COPY packages/database/schema.prisma packages/database/schema.prisma
RUN npm ci && npx prisma generate
COPY . .
RUN npm run build
CMD ["npm","run","api"]
