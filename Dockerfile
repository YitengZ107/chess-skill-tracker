FROM node:24-bookworm-slim
WORKDIR /app
RUN chown node:node /app
USER node
COPY --chown=node:node package.json package-lock.json ./
RUN npm ci
COPY --chown=node:node index.html vite.config.js ./
COPY --chown=node:node src ./src
COPY --chown=node:node public ./public
EXPOSE 5174
CMD ["node", "node_modules/vite/bin/vite.js", "--host", "0.0.0.0"]
