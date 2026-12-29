# The box the desk tests run in: Node 22 with the few programs the tests call. Built once, then kept by docker.
FROM node:22-bookworm
RUN apt-get update -q && apt-get install -y -q --no-install-recommends tmux lsof jq && rm -rf /var/lib/apt/lists/*
