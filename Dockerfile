# Optional legacy Rust fframes 2D backend (default WITH_RUST=0 keeps JS-only rebuilds ~3s!)
# Pass `--build-arg WITH_RUST=1` only if you need the legacy `--backend rust` binary.
ARG WITH_RUST=0

FROM debian:bookworm-slim AS rust-bin-0
RUN mkdir -p /out

FROM rust:1-bookworm AS rust-bin-1

RUN apt-get update && apt-get install -y --no-install-recommends \
    pkg-config \
    clang \
    nasm \
    cmake \
    libavcodec-dev \
    libavformat-dev \
    libavutil-dev \
    libswscale-dev \
    libswresample-dev \
    libavfilter-dev \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /build/engine-2d
COPY engine-2d/Cargo.toml ./
COPY engine-2d/src ./src

RUN cargo build --release \
    && mkdir -p /out \
    && cp /build/engine-2d/target/release/engine-2d /out/engine-2d

FROM rust-bin-${WITH_RUST} AS rust-artifacts

# Stage 2: Runtime (FFmpeg + Python edge-tts + Node 22 + Playwright Chromium + optional engine-2d)
FROM debian:bookworm-slim AS runtime

ENV DEBIAN_FRONTEND=noninteractive \
    PATH="/opt/venv/bin:${PATH}" \
    PLAYWRIGHT_BROWSERS_PATH=/ms-playwright

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    curl \
    gnupg \
    ffmpeg \
    fontconfig \
    python3 \
    python3-venv \
    python3-pip \
    && mkdir -p /etc/apt/keyrings \
    && curl -fsSL https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key \
       | gpg --dearmor -o /etc/apt/keyrings/nodesource.gpg \
    && echo "deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_22.x nodistro main" \
       > /etc/apt/sources.list.d/nodesource.list \
    && apt-get update && apt-get install -y --no-install-recommends nodejs \
    && rm -rf /var/lib/apt/lists/*

# Python venv with edge-tts (fallback) and Wayu Kokoro Thai v1 dependencies
RUN python3 -m venv /opt/venv \
    && /opt/venv/bin/pip install --no-cache-dir --upgrade pip \
    && /opt/venv/bin/pip install --no-cache-dir \
        edge-tts \
        onnxruntime \
        huggingface_hub \
        numpy \
        tltk \
        sklearn-crfsuite \
        nltk \
        gensim \
        pythainlp

WORKDIR /workspace

# Node dependencies + Playwright Chromium with SwiftShader/ANGLE deps
COPY package.json ./
RUN npm install --omit=dev \
    && npx playwright install chromium --with-deps \
    && rm -rf /var/lib/apt/lists/*

# Kanit fonts for Thai subtitles and SVG rendering
COPY assets/fonts/ /usr/share/fonts/kanit/
RUN fc-cache -f

# OmniVoice TTS dependencies (CPU-only PyTorch to avoid multi-GB CUDA wheels)
RUN /opt/venv/bin/pip install --no-cache-dir \
        --index-url https://download.pytorch.org/whl/cpu \
        torch \
        torchaudio \
    && /opt/venv/bin/pip install --no-cache-dir \
        soundfile \
        omnivoice

# Optional compiled Rust 2D binary + runtime core, styles & asset catalog
COPY --from=rust-artifacts /out/ /usr/local/bin/
COPY core/ ./core/
COPY styles/ ./styles/
COPY assets/ ./assets/

RUN mkdir -p /workspace/projects

ENTRYPOINT ["node", "/workspace/core/cli.mjs"]
CMD ["doctor"]
