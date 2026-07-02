FROM node:22-bookworm-slim AS source

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates git python3 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /build
RUN git clone --depth 1 https://github.com/NousResearch/hermes-agent.git .
RUN cd web && npm ci && npm run build

FROM debian:bookworm-slim

ENV DEBIAN_FRONTEND=noninteractive \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates curl git python3 python3-pip python3-venv ripgrep \
    libavdevice-dev libavfilter-dev libopus-dev libvpx-dev pkg-config libsrtp2-dev build-essential \
    && rm -rf /var/lib/apt/lists/*

RUN useradd -m -s /bin/bash hermesuser

WORKDIR /home/hermesuser/app
COPY --from=source --chown=hermesuser:hermesuser /build ./
COPY patch_server.py /tmp/patch_server.py

RUN python3 /tmp/patch_server.py \
    && python3 -m venv /home/hermesuser/venv \
    && /home/hermesuser/venv/bin/pip install --no-cache-dir . fastapi uvicorn aiohttp python-multipart aiortc websockets \
    && mkdir -p /home/hermesuser/.hermes \
    && chown -R hermesuser:hermesuser /home/hermesuser

ENV PATH="/home/hermesuser/venv/bin:$PATH"

USER hermesuser
WORKDIR /home/hermesuser

CMD ["hermes", "gateway", "run"]
