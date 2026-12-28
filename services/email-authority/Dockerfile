FROM node:24-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts
COPY services/email-authority/ ./services/email-authority/
COPY experiments/managed-signer/sign.mjs experiments/managed-signer/authorize.mjs ./experiments/managed-signer/
USER node
EXPOSE 8080
CMD ["node", "services/email-authority/server.mjs"]
