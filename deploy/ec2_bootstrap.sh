#!/usr/bin/env bash
# Idempotent bootstrap for the production EC2 host (Ubuntu 24.04, t3.small 2 GB RAM).
# Adds a 4 GB swap file (needed to build Rust + Next.js safely) and installs Docker + Compose.
set -euo pipefail

if [ "$(id -u)" -ne 0 ]; then
  echo "run as root: sudo bash deploy/ec2_bootstrap.sh"
  exit 1
fi

if ! swapon --show | grep -q '/swapfile'; then
  echo "[swap] creating 4G /swapfile"
  fallocate -l 4G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile >/dev/null
  swapon /swapfile
  grep -q '/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
else
  echo "[swap] already active"
fi

if ! command -v docker >/dev/null 2>&1; then
  echo "[docker] installing"
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -y
  apt-get install -y ca-certificates curl
  curl -fsSL https://get.docker.com | sh
  usermod -aG docker ubuntu || true
else
  echo "[docker] already installed"
fi

docker --version
docker compose version
echo "[bootstrap] done"
