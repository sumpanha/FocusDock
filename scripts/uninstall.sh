#!/usr/bin/env bash
set -euo pipefail

# FocusDock uninstaller for Linux & macOS
# Usage:
#   curl -fsSL https://raw.githubusercontent.com/sumpanha/FocusDock/main/scripts/uninstall.sh | bash
# Optional flags:
#   --purge   Also delete local SQLite focus history, tasks, and hosts backups

PURGE=false
for arg in "$@"; do
  case "$arg" in
    --purge) PURGE=true ;;
  esac
done

CYAN='\033[0;36m'
GREEN='\033[0;32m'
RESET='\033[0m'

info()    { printf "${CYAN}==>${RESET} %s\n" "$1"; }
success() { printf "${GREEN}✔${RESET} %s\n" "$1"; }

OS="$(uname -s)"
info "Removing FocusDock (${OS})..."

if [[ "${OS}" == "Linux" ]]; then
  rm -f "${HOME}/.local/bin/focusdock"
  rm -f "${HOME}/.local/share/applications/focusdock.desktop"
  rm -f "${HOME}/.local/share/icons/hicolor/512x512/apps/focusdock.png"
  rm -rf "${HOME}/.local/share/focusdock-src"

  if command -v update-desktop-database >/dev/null 2>&1; then
    update-desktop-database "${HOME}/.local/share/applications" >/dev/null 2>&1 || true
  fi

  if [[ "${PURGE}" == "true" ]]; then
    rm -rf "${HOME}/.local/share/app.focusdock.desktop" \
           "${HOME}/.config/app.focusdock.desktop" \
           "${HOME}/.cache/app.focusdock.desktop"
    success "Removed local FocusDock database and settings."
  fi
elif [[ "${OS}" == "Darwin" ]]; then
  rm -rf "/Applications/FocusDock.app" "${HOME}/Applications/FocusDock.app"
  rm -rf "${HOME}/.local/share/focusdock-src"

  if [[ "${PURGE}" == "true" ]]; then
    rm -rf "${HOME}/Library/Application Support/app.focusdock.desktop" \
           "${HOME}/Library/Caches/app.focusdock.desktop"
    success "Removed local FocusDock database and settings."
  fi
fi

success "FocusDock has been uninstalled."
if [[ "${PURGE}" == "false" ]]; then
  echo "Note: Your local focus history was kept. Re-run with '--purge' to delete it too."
fi
