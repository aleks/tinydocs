.PHONY: build web test fmt-go fmt-check-go lint-go check run dev

STATICCHECK_VERSION := v0.8.2
VERSION ?=
REVISION ?=
LDFLAGS ?= -X github.com/aleks/tinydocs/internal/buildinfo.Version=$(VERSION) -X github.com/aleks/tinydocs/internal/buildinfo.Revision=$(REVISION)

build: web
	CGO_ENABLED=0 go build -trimpath -ldflags "$(LDFLAGS)" -o tinydocs .

web:
	npm --prefix web ci
	npm --prefix web run build

test:
	go test -race $$(go list ./... | grep -v '/node_modules/')
	go vet $$(go list ./... | grep -v '/node_modules/')

fmt-go:
	sh scripts/go-format.sh write

fmt-check-go:
	sh scripts/go-format.sh check

lint-go: fmt-check-go
	go vet $$(go list ./... | grep -v '/node_modules/')
	go run honnef.co/go/tools/cmd/staticcheck@$(STATICCHECK_VERSION) $$(go list ./... | grep -v '/node_modules/')

check:
	node scripts/generate-openapi.mjs --check
	npm --prefix site run check
	npm --prefix web run check
	npm --prefix web run build
	$(MAKE) lint-go
	CGO_ENABLED=0 go build -trimpath -ldflags "$(LDFLAGS)" -o tinydocs .
	$(MAKE) test
	npm --prefix web run test:e2e
	npm --prefix site run test:browser

run:
	go run .

dev:
	npm --prefix web run dev
