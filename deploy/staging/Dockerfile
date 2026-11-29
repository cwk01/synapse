FROM node:26.13.1-bookworm AS build
RUN apt-get update \
    && apt-get install -y --no-install-recommends git g++ make python3 \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /opt/synapse
COPY . .
RUN npm install --global "$(node -p 'require("./package.json").packageManager')" \
    && pnpm --filter @t3tools/monorepo --filter 't3...' --filter '@t3tools/web...' \
        --filter '@t3tools/scripts...' install --frozen-lockfile
ARG APP_VERSION
RUN test -n "$APP_VERSION" \
    && APP_VERSION="$APP_VERSION" pnpm exec vp run --filter t3 build \
    && test -s apps/server/dist/client/index.html

FROM node:26.13.1-bookworm-slim
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl git libatomic1 openssh-client ripgrep \
    && rm -rf /var/lib/apt/lists/* \
    && install -d -o node -g node /workspace
WORKDIR /opt/synapse
COPY --from=build /opt/synapse/node_modules ./node_modules
COPY --from=build /opt/synapse/apps/server/node_modules ./apps/server/node_modules
COPY --from=build /opt/synapse/apps/server/dist ./apps/server/dist
COPY --from=build /opt/synapse/LICENSE /opt/synapse/TRADEMARK.md ./
RUN printf '%s\n' '#!/bin/sh' 'exec node /opt/synapse/apps/server/dist/bin.mjs "$@"' > /usr/local/bin/t3 \
    && chmod 0755 /usr/local/bin/t3
ENV HOME=/home/node T3CODE_PORT=3774
USER node
WORKDIR /workspace
EXPOSE 3774
CMD ["t3", "serve", "--host", "0.0.0.0", "--port", "3774", "--no-browser"]
