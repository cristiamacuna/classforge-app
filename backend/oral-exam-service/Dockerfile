FROM golang:1.24.3-bookworm AS builder

RUN --mount=type=cache,target=/var/cache/apt,sharing=locked \
    --mount=type=cache,target=/var/lib/apt,sharing=locked \
    apt-get update && apt-get install -y ca-certificates curl ffmpeg git

ENV GONOSUMDB="*"
ENV GOFLAGS="-mod=mod"
WORKDIR /app
COPY go.mod go.sum ./
RUN --mount=type=cache,target=/go/pkg/mod go mod download
COPY . .
RUN --mount=type=cache,target=/go/pkg/mod \
    --mount=type=cache,target=/root/.cache/go-build \
    go build -o oral-exam-service .

FROM ubuntu:22.04
RUN --mount=type=cache,target=/var/cache/apt,sharing=locked \
    --mount=type=cache,target=/var/lib/apt,sharing=locked \
    apt-get update && apt-get install -y ca-certificates ffmpeg

COPY --from=builder /app/oral-exam-service /app/oral-exam-service
RUN mkdir -p /app/uploads
WORKDIR /app
EXPOSE 8083
CMD ["./oral-exam-service"]
