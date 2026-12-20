# sam build (BuildMethod: makefile) for the OR-Tools layer. Installed from the manylinux aarch64
# wheels so the layer matches the arm64 Lambda no matter which host builds it. Only the cpsat
# function attaches this layer; every other function stays free of OR-Tools.
build-CpsatDepsLayer:
	mkdir -p $(ARTIFACTS_DIR)/python
	uv pip install -r requirements.txt --target $(ARTIFACTS_DIR)/python \
		--python-platform aarch64-manylinux_2_28 --python-version 3.12 --only-binary :all: --no-compile
	find $(ARTIFACTS_DIR) -name __pycache__ -type d -prune -exec rm -rf {} +
	rm -rf $(ARTIFACTS_DIR)/python/bin
