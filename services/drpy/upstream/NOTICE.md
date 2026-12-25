# drpyS runtime provenance

The prebuilt `drpy-node-bundle/libs/localDsCore.bundled.js` and its SQLite WebAssembly asset originally came from the following upstream revision.

- Repository: https://github.com/Hululu007/drpy-node
- Revision: `295f2b7047e14122d542a7736cb931e81abcf85c`
- Original source URL (historical reference): https://github.com/Hululu007/drpy-node/tree/295f2b7047e14122d542a7736cb931e81abcf85c
- Checksums: `scripts/install-drpy.mjs`

MQTV preserves the two unmodified runtime files in the published image `ghcr.io/maolikeqvq/mqtv-drpy:sha-c80aa30c4a7b9ac5264f1d4f5881f67b67d5ca7b`. Docker builds pin the image digest in `Dockerfile.drpy`. The standalone installer pins the compressed layer digest in `scripts/install-drpy.mjs`. Both paths check the original file digests before use.

The runtime is kept in `.runtime/drpy`, outside the application bundle. The upstream repository's `LICENSE` file is retained here as `COPYING` (GNU GPL version 3). Its package manifest separately declares MIT. The original license text, provenance and embedded notices are retained.

`services/drpy/server.mjs` is the LibreTV HTTP host. `services/drpy/rules/cctv-public.js` is a locally maintained public CCTV rule, executed through the actual drpyS engine. The upstream full web application, plugin manager, PHP host, and Python daemon are not launched.
