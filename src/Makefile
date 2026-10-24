PNPM ?= pnpm
BIN ?= bin/openchrome

.PHONY: help install-deps build go-build extension-build testbed-build install fmt vet test test-go test-ext e2e e2e-headed testbed release

help:
	@echo "Available targets:"
	@echo "  install-deps     Install JS dependencies and the Playwright Chromium"
	@echo "  build            Build the CLI and the extension"
	@echo "  go-build         Build the openchrome CLI into $(BIN)"
	@echo "  extension-build  Build the extension into apps/extension/dist"
	@echo "  testbed-build    Build the React SPA used by the testbed"
	@echo "  install          Build and register the native host for your browsers"
	@echo "  testbed          Serve the testbed on http://localhost:8700"
	@echo "  fmt              Format Go code"
	@echo "  vet              Run go vet"
	@echo "  test             Go + extension unit tests"
	@echo "  e2e              Playwright end-to-end tests (headless)"
	@echo "  e2e-headed       Playwright end-to-end tests with a visible browser"
	@echo "  release          Build release binaries and extension zips into dist/"

install-deps:
	$(PNPM) install
	$(PNPM) --dir test/e2e exec playwright install chromium

build: go-build extension-build

go-build:
	go build -o $(BIN) ./cmd/openchrome

extension-build:
	$(PNPM) --dir apps/extension build

testbed-build:
	$(PNPM) --dir testbed/spa build

install: build
	./$(BIN) install

testbed: testbed-build
	go run ./testbed/server

fmt:
	gofmt -w ./cmd ./internal ./schemas ./testbed

vet:
	go vet ./...

test: test-go test-ext

test-go:
	go test -race ./...

test-ext:
	$(PNPM) --dir apps/extension test

e2e:
	$(PNPM) --dir test/e2e test

e2e-headed:
	HEADED=1 $(PNPM) --dir test/e2e test

release:
	./scripts/release.sh
