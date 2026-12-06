#!/bin/bash
# Run on the Mac after npm ci && npm run build, with full Xcode installed.
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ "$(uname -s)" != Darwin ]]; then
  echo "Este paso necesita macOS y Xcode."
  exit 1
fi
if [[ ! -f dist/extension/safari/manifest.json ]]; then
  echo "Ejecuta npm ci y npm run build antes de empaquetar Safari."
  exit 1
fi
if xcrun --find safari-web-extension-packager >/dev/null 2>&1; then
  packager=safari-web-extension-packager
elif xcrun --find safari-web-extension-converter >/dev/null 2>&1; then
  packager=safari-web-extension-converter
else
  echo "Instala Xcode completo, ábrelo una vez y selecciona sus herramientas de desarrollo."
  exit 1
fi
xcrun "$packager" "$PWD/dist/extension/safari" --project-location "$PWD/safari-project" --app-name OpenChess --bundle-identifier org.openchess.review --macos-only --swift --copy-resources
