#!/bin/bash
#
# dev_up.sh - Development server startup script
# Spins up both backend and frontend servers, piping logs to console
#

set -e

# Colors for output
BACKEND_COLOR="\033[36m"   # Cyan
FRONTEND_COLOR="\033[33m"  # Yellow
RESET="\033[0m"
BOLD="\033[1m"

# Get script directory
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"

# Cleanup function
cleanup() {
    echo -e "\n${BOLD}Shutting down...${RESET}"
    
    if [ -n "$BACKEND_PID" ]; then
        kill $BACKEND_PID 2>/dev/null || true
        wait $BACKEND_PID 2>/dev/null || true
    fi
    
    if [ -n "$FRONTEND_PID" ]; then
        kill $FRONTEND_PID 2>/dev/null || true
        wait $FRONTEND_PID 2>/dev/null || true
    fi
    
    echo -e "[${BOLD}SYSTEM${RESET}] Servers stopped"
    exit 0
}

# Set trap for cleanup
trap cleanup INT TERM EXIT

# Helper function for logging
log() {
    local service="$1"
    local message="$2"
    local color=""
    
    case "$service" in
        backend) color="$BACKEND_COLOR" ;;
        frontend) color="$FRONTEND_COLOR" ;;
        *) color="" ;;
    esac
    
    echo -e "${color}[${BOLD}$(echo "$service" | tr '[:lower:]' '[:upper:]')${RESET}${color}]${RESET} $message"
}

# Detect local IP address
LOCAL_IP=$(ipconfig getifaddr en0 || ipconfig getifaddr en1 || echo "127.0.0.1")
export EXPO_PUBLIC_API_URL="http://${LOCAL_IP}:8000/api"

echo -e "\n${BOLD}🎾 Ping Pong Pro - Development Servers${RESET}\n"
log "system" "Detected local IP: ${LOCAL_IP}"
log "system" "Backend API URL: ${EXPO_PUBLIC_API_URL}"

# Start backend
cd "$PROJECT_ROOT/backend"
log "backend" "Starting FastAPI server on http://0.0.0.0:8000"
uv run uvicorn main:app --host 0.0.0.0 --port 8000 --reload 2>&1 | while read line; do
    log "backend" "$line"
done &
BACKEND_PID=$!

# Prepare frontend
cd "$PROJECT_ROOT/frontend"
if [ ! -d "node_modules" ]; then
    log "frontend" "Installing dependencies..."
    npm install
fi

# Verify Expo dependencies
log "frontend" "Verifying Expo SDK dependencies..."
CI=1 npx expo install --check || true

# Start frontend
log "frontend" "Starting Expo dev server (Metro)..."
npm run start 2>&1 | while read line; do
    log "frontend" "$line"
done &
FRONTEND_PID=$!

log "system" "Both servers starting... Press Ctrl+C to stop"
echo ""

# Wait for both processes
wait $BACKEND_PID $FRONTEND_PID
