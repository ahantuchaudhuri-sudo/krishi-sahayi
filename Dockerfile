FROM node:24-alpine
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=4173 \
    DATA_FILE=/data/data.json
WORKDIR /app
COPY --chown=node:node index.html server.js package.json ./
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME ["/data"]
EXPOSE 4173
CMD ["node", "server.js"]
