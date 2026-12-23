FROM node:22-alpine
WORKDIR /srv/forge
ENV NODE_ENV=production PORT=7860
COPY --chown=node:node server.mjs ./
COPY --chown=node:node public/ ./public/
USER node
EXPOSE 7860
CMD ["node","server.mjs"]
