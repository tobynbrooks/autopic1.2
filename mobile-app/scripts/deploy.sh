#!/usr/bin/env bash

set -euo pipefail

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")"/.. && pwd)"

cd "$PROJECT_ROOT"

echo "🔍 Running lint..."
npx expo lint

echo "🩺 Running expo-doctor..."
npx expo-doctor

echo "🏗️ Building iOS production binary..."
npx eas build --platform ios --profile production --non-interactive --wait

echo "🚀 Submitting build to Apple TestFlight (App Store Connect)..."
npx eas submit --platform ios --profile production --latest --non-interactive

echo "✅ Deployment pipeline finished."
echo "📦 Build is now available in App Store Connect TestFlight."
