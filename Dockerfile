FROM node:22-alpine

WORKDIR /app
COPY package.json lib.mjs server.mjs ./
COPY bin ./bin

USER node
ENTRYPOINT ["node", "/app/bin/einvoicelint-mcp.mjs"]
