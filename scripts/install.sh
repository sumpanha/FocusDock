#!/usr/bin/env bash
set -euo pipefail

# FocusDock one-line installer for Linux & macOS
# Usage:
#   curl -fsSL https://raw.githubusercontent.com/sumpanha/FocusDock/main/scripts/install.sh | bash
# Optional flags:
#   --from-source   Skip release download and build locally from GitHub main

REPO="sumpanha/FocusDock"
APP_NAME="FocusDock"
BIN_NAME="focusdock"
INSTALL_BIN_DIR="${HOME}/.local/bin"
ICON_DIR="${HOME}/.local/share/icons/hicolor/512x512/apps"
DESKTOP_DIR="${HOME}/.local/share/applications"
SRC_DIR="${HOME}/.local/share/focusdock-src"
FORCE_SOURCE=false

for arg in "$@"; do
  case "$arg" in
    --from-source) FORCE_SOURCE=true ;;
    -h|--help)
      echo "FocusDock Installer"
      echo "Usage: curl -fsSL https://raw.githubusercontent.com/${REPO}/main/scripts/install.sh | bash"
      echo "Flags:"
      echo "  --from-source   Build FocusDock locally from source instead of downloading a release"
      exit 0
      ;;
  esac
done

CYAN='\033[0;36m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
BOLD='\033[1m'
RESET='\033[0m'

info()    { printf "${CYAN}==>${RESET} ${BOLD}%s${RESET}\n" "$1"; }
success() { printf "${GREEN}✔${RESET} %s\n" "$1"; }
warn()    { printf "${YELLOW}!${RESET} %s\n" "$1"; }
fail()    { printf "${RED}✖${RESET} %s\n" "$1" >&2; exit 1; }

need_cmd() {
  command -v "$1" >/dev/null 2>&1 || fail "Missing required command: $1"
}

OS="$(uname -s)"
ARCH="$(uname -m)"

info "Installing ${APP_NAME} (${OS} / ${ARCH})..."
need_cmd curl

install_linux_desktop_entry() {
  local exec_path="$1"
  local icon_path="$2"

  mkdir -p "${DESKTOP_DIR}" "${ICON_DIR}"

  if [[ -f "${icon_path}" ]]; then
    cp "${icon_path}" "${ICON_DIR}/${BIN_NAME}.png"
  else
    curl -fsSL "https://raw.githubusercontent.com/${REPO}/main/public/icon.png" \
      -o "${ICON_DIR}/${BIN_NAME}.png" || true
  fi

  cat > "${DESKTOP_DIR}/${BIN_NAME}.desktop" <<EOF
[Desktop Entry]
Name=FocusDock
Comment=Local-first deep-work focus timer, daily task queue, and distraction blocker
Exec=${exec_path}
Icon=${ICON_DIR}/${BIN_NAME}.png
Terminal=false
Type=Application
Categories=Utility;Office;ProjectManagement;
StartupWMClass=focusdock
EOF

  if command -v update-desktop-database >/dev/null 2>&1; then
    update-desktop-database "${DESKTOP_DIR}" >/dev/null 2>&1 || true
  fi
}

print_path_hint() {
  case ":${PATH}:" in
    *":${INSTALL_BIN_DIR}:"*) ;;
    *)
      warn "${INSTALL_BIN_DIR} is not in your PATH yet."
      echo "    Add this to your ~/.bashrc or ~/.zshrc:"
      echo "      export PATH=\"\$HOME/.local/bin:\$PATH\""
      ;;
  esac
}

try_install_from_release() {
  local api_url="https://api.github.com/repos/${REPO}/releases/latest"
  local release_json
  release_json="$(curl -fsSL "${api_url}" 2>/dev/null || true)"

  if [[ -z "${release_json}" ]] || echo "${release_json}" | grep -q '"message": "Not Found"'; then
    return 1
  fi

  local download_url=""

  if [[ "${OS}" == "Linux" ]]; then
    # Prefer universal AppImage so installation works on any distro without root.
    if [[ "${ARCH}" == "x86_64" || "${ARCH}" == "amd64" ]]; then
      download_url="$(echo "${release_json}" | grep -Eo 'https://[^"]+\.AppImage' | grep -Ei 'amd64|x86_64' | head -n 1 || true)"
    elif [[ "${ARCH}" == "aarch64" || "${ARCH}" == "arm64" ]]; then
      download_url="$(echo "${release_json}" | grep -Eo 'https://[^"]+\.AppImage' | grep -Ei 'aarch64|arm64' | head -n 1 || true)"
    fi
    if [[ -z "${download_url}" ]]; then
      download_url="$(echo "${release_json}" | grep -Eo 'https://[^"]+\.AppImage' | head -n 1 || true)"
    fi

    [[ -n "${download_url}" ]] || return 1

    info "Downloading latest Linux release..."
    mkdir -p "${INSTALL_BIN_DIR}"
    local target="${INSTALL_BIN_DIR}/${BIN_NAME}"
    curl -fL --progress-bar "${download_url}" -o "${target}"
    chmod +x "${target}"

    install_linux_desktop_entry "${target}" ""
    success "${APP_NAME} installed to ${target}"
    print_path_hint
    echo ""
    echo "Run '${BIN_NAME}' from your terminal or launch '${APP_NAME}' from your app menu!"
    return 0
  elif [[ "${OS}" == "Darwin" ]]; then
    if [[ "${ARCH}" == "arm64" ]]; then
      download_url="$(echo "${release_json}" | grep -Eo 'https://[^"]+\.dmg' | grep -Ei 'aarch64|arm64' | head -n 1 || true)"
    else
      download_url="$(echo "${release_json}" | grep -Eo 'https://[^"]+\.dmg' | grep -Ei 'x64|x86_64' | head -n 1 || true)"
    fi
    if [[ -z "${download_url}" ]]; then
      download_url="$(echo "${release_json}" | grep -Eo 'https://[^"]+\.dmg' | head -n 1 || true)"
    fi

    [[ -n "${download_url}" ]] || return 1

    local tmp_dmg
    tmp_dmg="$(mktemp -t focusdock.XXXXXX.dmg)"
    info "Downloading latest macOS release..."
    curl -fL --progress-bar "${download_url}" -o "${tmp_dmg}"

    info "Mounting disk image and installing to /Applications..."
    local mount_point
    mount_point="$(hdiutil attach "${tmp_dmg}" -nobrowse -noautoopen | awk '/\/Volumes\// {print substr($0, index($0, "/Volumes/"))}' | tail -n 1)"
    if [[ -z "${mount_point}" ]]; then
      rm -f "${tmp_dmg}"
      fail "Failed to mount FocusDock disk image."
    fi

    local app_src="${mount_point}/${APP_NAME}.app"
    local dest_dir="/Applications"
    if [[ ! -w "${dest_dir}" ]]; then
      dest_dir="${HOME}/Applications"
      mkdir -p "${dest_dir}"
    fi

    rm -rf "${dest_dir}/${APP_NAME}.app"
    cp -R "${app_src}" "${dest_dir}/${APP_NAME}.app"
    hdiutil detach "${mount_point}" -quiet || true
    rm -f "${tmp_dmg}"

    success "${APP_NAME} installed to ${dest_dir}/${APP_NAME}.app"
    echo "Launch ${APP_NAME} from Spotlight or Applications!"
    return 0
  fi

  return 1
}

install_from_source() {
  info "Building ${APP_NAME} locally from source..."
  need_cmd git
  need_cmd node
  need_cmd npm
  need_cmd cargo

  if [[ "${OS}" == "Linux" ]]; then
    if ! pkg-config --exists webkit2gtk-4.1 libsoup-3.0 2>/dev/null; then
      warn "Missing Tauri Linux development headers (webkit2gtk-4.1 / libsoup-3.0)."
      if command -v dnf >/dev/null 2>&1; then
        echo "    Install them on Fedora with:"
        echo "      sudo dnf install -y webkit2gtk4.1-devel libsoup3-devel openssl-devel libappindicator-gtk3-devel librsvg2-devel"
      elif command -v apt-get >/dev/null 2>&1; then
        echo "    Install them on Debian/Ubuntu with:"
        echo "      sudo apt-get update && sudo apt-get install -y libwebkit2gtk-4.1-dev build-essential curl wget file libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev"
      elif command -v pacman >/dev/null 2>&1; then
        echo "    Install them on Arch with:"
        echo "      sudo pacman -S --needed webkit2gtk-4.1 base-devel curl wget file openssl appmenu-gtk-module libappindicator-gtk3 librsvg"
      fi
      fail "Please install the Tauri system libraries above and re-run this installer."
    fi
  fi

  if [[ -d "${SRC_DIR}/.git" ]]; then
    info "Updating existing source checkout in ${SRC_DIR}..."
    git -C "${SRC_DIR}" fetch --depth 1 origin main
    git -C "${SRC_DIR}" reset --hard origin/main
  else
    rm -rf "${SRC_DIR}"
    info "Cloning https://github.com/${REPO}.git ..."
    git clone --depth 1 "https://github.com/${REPO}.git" "${SRC_DIR}"
  fi

  cd "${SRC_DIR}"
  info "Installing frontend dependencies..."
  npm ci --no-audit --no-fund || npm install --no-audit --no-fund

  info "Compiling FocusDock desktop binary (first build takes ~1-2 minutes)..."
  npm run build
  cargo build --release --manifest-path src-tauri/Cargo.toml

  if [[ "${OS}" == "Linux" ]]; then
    mkdir -p "${INSTALL_BIN_DIR}"
    local bin_src="${SRC_DIR}/src-tauri/target/release/${BIN_NAME}"
    local bin_dst="${INSTALL_BIN_DIR}/${BIN_NAME}"
    cp "${bin_src}" "${bin_dst}"
    chmod +x "${bin_dst}"

    install_linux_desktop_entry "${bin_dst}" "${SRC_DIR}/public/icon.png"
    success "${APP_NAME} built and installed to ${bin_dst}"
    print_path_hint
    echo ""
    echo "Run '${BIN_NAME}' from your terminal or open '${APP_NAME}' from your app launcher!"
  elif [[ "${OS}" == "Darwin" ]]; then
    npm run tauri build -- --bundles app
    local app_bundle="${SRC_DIR}/src-tauri/target/release/bundle/macos/${APP_NAME}.app"
    local dest_dir="/Applications"
    if [[ ! -w "${dest_dir}" ]]; then
      dest_dir="${HOME}/Applications"
      mkdir -p "${dest_dir}"
    fi
    rm -rf "${dest_dir}/${APP_NAME}.app"
    cp -R "${app_bundle}" "${dest_dir}/${APP_NAME}.app"
    success "${APP_NAME} installed to ${dest_dir}/${APP_NAME}.app"
  else
    fail "Unsupported OS: ${OS}"
  fi
}

if [[ "${FORCE_SOURCE}" == "false" ]] && try_install_from_release; then
  exit 0
fi

if [[ "${FORCE_SOURCE}" == "false" ]]; then
  warn "No published prebuilt GitHub Release found for ${OS}/${ARCH} yet — falling back to local source build."
fi

install_from_source
