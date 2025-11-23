#!/bin/bash

echo "Starting Tyre Rewards Admin Panel..."
echo "Admin panel will be available at: http://localhost:3001"
echo ""

cd admin-panel

# Check if node_modules exists, if not install dependencies
if [ ! -d "node_modules" ]; then
  echo "Installing dependencies..."
  npm install
fi

npm run dev