FROM node:22-bookworm-slim AS frontend
WORKDIR /app/web
COPY web/package*.json ./
RUN npm ci
COPY web/index.html web/tsconfig.json web/vite.config.ts ./
COPY web/src/ ./src/
COPY web/blog/ ./blog/
ARG VITE_SELLER_NAME
ARG VITE_SUPPORT_EMAIL
RUN npm run build:hosted

FROM golang:1.26-bookworm AS backend
WORKDIR /app
COPY go.mod go.sum ./
RUN go mod download
COPY cmd/ ./cmd/
COPY internal/ ./internal/
COPY web/assets.go ./web/assets.go
# web/assets.go embeds these: every file it names has to be copied here.
COPY web/src/workbook-demo.json web/src/shop-catalog.json ./web/src/
COPY web/src/invitation/templates/ ./web/src/invitation/templates/
COPY web/src/couple/card.jpg ./web/src/couple/
RUN CGO_ENABLED=0 go build -trimpath -o /shaadi-planner ./cmd/shaadi-planner

FROM debian:bookworm-slim
WORKDIR /app
COPY --from=backend /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/ca-certificates.crt
COPY --from=backend /shaadi-planner /usr/local/bin/shaadi-planner
COPY --from=frontend /app/web/dist ./web/dist
USER 65532:65532
ENTRYPOINT ["/usr/local/bin/shaadi-planner"]
