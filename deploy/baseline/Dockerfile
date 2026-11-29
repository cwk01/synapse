FROM node:24-bookworm
ARG T3_VERSION=0.1.13
RUN apt-get update && apt-get install -y --no-install-recommends libatomic1 git ca-certificates curl openssh-client ripgrep && rm -rf /var/lib/apt/lists/* \
    && npm install -g "t3@${T3_VERSION}" && t3 --version
ENV HOME=/home/node
USER node
WORKDIR /workspace
EXPOSE 3773
CMD ["t3", "serve", "--host", "0.0.0.0", "--port", "3773"]
