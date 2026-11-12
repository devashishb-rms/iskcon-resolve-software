#!/usr/bin/env bash
# Redeploy ISKCON Resolve to the server in one command:   deploy/deploy.sh
# Uploads the app, restarts the service, checks it is healthy. The database (/var/lib/iskcon-resolve) is never touched.
# Override with: HOST=ec2-user@1.2.3.4 KEY=~/.ssh/other-key deploy/deploy.sh
set -euo pipefail
HOST="${HOST:-ec2-user@13.211.69.125}"
KEY="${KEY:-$HOME/.ssh/iskcon-saas}"
URL="${URL:-https://13-211-69-125.sslip.io}"
cd "$(dirname "$0")/.."

echo "1/4 running the API tests"
node --test tests/api.test.js >/dev/null

echo "2/4 packing"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
COPYFILE_DISABLE=1 tar czf "$TMP/rs.tgz" --exclude='._*' --exclude=node_modules --exclude=.git --exclude=data --exclude=tests --exclude=docs --exclude=test-results \
  server.js package.json server scripts public deploy

echo "3/4 uploading and restarting"
SSH=(ssh -i "$KEY" -o IdentitiesOnly=yes "$HOST")
scp -i "$KEY" -o IdentitiesOnly=yes "$TMP/rs.tgz" "$HOST:/tmp/rs.tgz" >/dev/null
"${SSH[@]}" 'set -e
  sudo find /opt/iskcon-resolve -mindepth 1 -maxdepth 1 -exec rm -rf {} +
  sudo tar xzf /tmp/rs.tgz -C /opt/iskcon-resolve 2>/dev/null
  sudo chown -R root:root /opt/iskcon-resolve
  sudo cp /opt/iskcon-resolve/deploy/iskcon-resolve.service /etc/systemd/system/ && sudo systemctl daemon-reload
  sudo systemctl restart iskcon-resolve && rm -f /tmp/rs.tgz'

echo "4/4 checking"
for i in 1 2 3 4 5; do
  if curl -fsS "$URL/api/health" | grep -q '"ok":true'; then echo "healthy: $URL"; exit 0; fi
  sleep 2
done
echo "NOT healthy. Look at:  ssh $HOST 'sudo journalctl -u iskcon-resolve -n 50'" >&2; exit 1
