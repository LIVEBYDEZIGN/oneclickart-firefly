#!/bin/bash
# package-extension.sh — Creates a clean ZIP for Chrome Web Store submission
# Run from the extension root directory: bash package-extension.sh

EXTENSION_NAME="oneclickart-firefly"
VERSION=$(python3 -c "import json; d=json.load(open('manifest.json')); print(d['version'])")
OUTPUT="${EXTENSION_NAME}-v${VERSION}.zip"

echo "📦 Packaging ${EXTENSION_NAME} v${VERSION}..."

# Remove old package
rm -f "$OUTPUT"

# Create clean ZIP, excluding all dev/junk files
zip -r "$OUTPUT" . \
  -x ".git/*" \
  -x ".DS_Store" \
  -x "*/.DS_Store" \
  -x "*.broken" \
  -x "*_backup*" \
  -x "*.backup" \
  -x "*.partial" \
  -x "node_modules/*" \
  -x ".env" \
  -x "*.map" \
  -x "*.sh" \
  -x "CHROMEWEBSTORE.md" \
  -x "README.md" \
  -x "WALKTHROUGH.md" \
  -x "MARKETING_DESCRIPTION.md" \
  -x "example_prompts.txt" \
  -x "assets/icons/icon16_original.png" \
  -x "assets/icons/icon48_original.png"

SIZE=$(du -sh "$OUTPUT" | cut -f1)
echo ""
echo "✅ Package created: ${OUTPUT} (${SIZE})"
echo ""
echo "Contents:"
unzip -l "$OUTPUT" | grep -v "Archive\|Inflating\|^---\|files$" | awk '{print $4}' | grep -v "^$"
