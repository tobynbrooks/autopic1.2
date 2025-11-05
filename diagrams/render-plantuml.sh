#!/usr/bin/env bash
set -e

JAR_PATH="./plantuml.jar"
OUTPUT_DIR="./diagrams-out"

mkdir -p "$OUTPUT_DIR"

if [ ! -f "$JAR_PATH" ]; then
  echo "Downloading PlantUML..."
  curl -L -o "$JAR_PATH" https://github.com/plantuml/plantuml/releases/latest/download/plantuml.jar
fi

# --- Render each environment explicitly with parameters ---
echo "Rendering PlantUML diagrams..."

java -jar "$JAR_PATH" -DENV="Development" \
  -DSUPABASE_URL="https://dev.supabase.co" \
  -DSUPABASE_KEY="dev-key" \
  -DBACKEND_URL="https://api.dev.reward-autopic.com" \
  -tsvg deployment-template.puml -o "$OUTPUT_DIR"

java -jar "$JAR_PATH" -DENV="Production" \
  -DSUPABASE_URL="https://prod.supabase.co" \
  -DSUPABASE_KEY="prod-key" \
  -DBACKEND_URL="https://api.reward-autopic.com" \
  -tsvg deployment-template.puml -o "$OUTPUT_DIR"

echo "✅ Diagrams rendered with parameter substitution."