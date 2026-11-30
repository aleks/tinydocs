.PHONY: build web test fmt-go fmt-check-go lint-go check run dev

STATICCHECK_VERSION := v0.8.2
VERSION ?= dev

build: web
	CGO_ENABLED=0 go build -trimpath -ldflags "-X main.version=$(VERSION)" -o tinydocs .

web:
	npm --prefix web ci
	npm --prefix web run build

test:
	go test -race $$(go list ./... | grep -v '/node_modules/')
	go vet $$(go list ./... | grep -v '/node_modules/')

fmt-go:
	gofmt -w main.go internal

fmt-check-go:
	@test -z "$$(gofmt -l main.go internal)" || (gofmt -l main.go internal; exit 1)

lint-go: fmt-check-go
	go vet $$(go list ./... | grep -v '/node_modules/')
	go run honnef.co/go/tools/cmd/staticcheck@$(STATICCHECK_VERSION) $$(go list ./... | grep -v '/node_modules/')

check:
	npm --prefix web run check
	npm --prefix web run build
	$(MAKE) lint-go
	CGO_ENABLED=0 go build -trimpath -o tinydocs .
	$(MAKE) test
	npm --prefix web run test:e2e

run:
	go run .

dev:
	npm --prefix web run dev
