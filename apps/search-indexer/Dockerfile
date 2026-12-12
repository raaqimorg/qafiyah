# syntax=docker/dockerfile:1

FROM rust:1.99-alpine AS chef
RUN apk add --no-cache musl-dev clang-dev g++ && cargo install cargo-chef --locked --version 0.1.78
ENV RUSTFLAGS="-C target-feature=-crt-static"
WORKDIR /build

FROM chef AS planner
COPY Cargo.toml Cargo.lock ./
COPY apps/api apps/api
COPY apps/mcp apps/mcp
COPY apps/search-indexer apps/search-indexer
COPY crates crates
RUN cargo chef prepare --recipe-path recipe.json

FROM chef AS build
COPY --from=planner /build/recipe.json recipe.json
RUN cargo chef cook --release --locked --package qafiyah-search-indexer --recipe-path recipe.json
COPY Cargo.toml Cargo.lock ./
COPY apps/search-indexer apps/search-indexer
COPY crates crates
RUN cargo build --release --locked --package qafiyah-search-indexer \
    && cp target/release/qafiyah-search-indexer /qafiyah-search-indexer

FROM alpine:3.24 AS runtime
RUN apk add --no-cache tini libgcc libstdc++ && adduser -D -u 1000 indexer && install -d -o indexer -g indexer /search-index
COPY --from=build /qafiyah-search-indexer /usr/local/bin/qafiyah-search-indexer
COPY crates/elasticsearch/hunspell/ar /usr/share/hunspell/ar
ENV SEARCH_DICTIONARY_DIR=/usr/share/hunspell/ar
USER indexer
ENTRYPOINT ["/sbin/tini", "--"]
CMD ["/usr/local/bin/qafiyah-search-indexer"]
