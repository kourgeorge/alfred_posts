#!/bin/bash
# Deployment script for routing configuration changes
# This script updates nginx configs and restarts services on 192.168.1.77

set -e

echo "=== Alfred Routing Configuration Deployment ==="
echo ""

# Check if running on the correct server
if [ "$(hostname)" != "george-ubuntu" ]; then
    echo "Warning: This script should be run on 192.168.1.77 (george-ubuntu)"
    read -p "Continue anyway? (y/N) " -n 1 -r
    echo
    if [[ ! $REPLY =~ ^[Yy]$ ]]; then
        exit 1
    fi
fi

echo "Step 1: Backing up current nginx configurations..."
sudo cp /etc/nginx/sites-available/alfred /etc/nginx/sites-available/alfred.backup.$(date +%Y%m%d_%H%M%S) 2>/dev/null || true

echo "Step 2: Installing new nginx configurations..."
sudo cp nginx-alfred.conf /etc/nginx/sites-available/alfred
sudo cp nginx-alfstudio.conf /etc/nginx/sites-available/alfstudio
sudo cp nginx-autotrade.conf /etc/nginx/sites-available/autotrade

echo "Step 3: Creating symbolic links in sites-enabled..."
sudo ln -sf /etc/nginx/sites-available/alfred /etc/nginx/sites-enabled/alfred
sudo ln -sf /etc/nginx/sites-available/alfstudio /etc/nginx/sites-enabled/alfstudio
sudo ln -sf /etc/nginx/sites-available/autotrade /etc/nginx/sites-enabled/autotrade

echo "Step 4: Testing nginx configuration..."
sudo nginx -t

if [ $? -ne 0 ]; then
    echo "ERROR: nginx configuration test failed!"
    echo "Rolling back..."
    sudo rm -f /etc/nginx/sites-enabled/alfstudio /etc/nginx/sites-enabled/autotrade
    exit 1
fi

echo "Step 5: Reloading nginx..."
sudo systemctl reload nginx

echo "Step 6: Checking if alfred-web service exists..."
if systemctl list-unit-files | grep -q alfred-web.service; then
    echo "Updating alfred-web service to use port 8789..."
    sudo systemctl stop alfred-web
    # The service file should already be updated in the repo
    sudo systemctl daemon-reload
    sudo systemctl start alfred-web
    sudo systemctl status alfred-web --no-pager
else
    echo "alfred-web service not found. You may need to:"
    echo "  1. Build the project: npm run build"
    echo "  2. Install the service: sudo ./install.sh"
    echo "  3. Or manually start with: PORT=8789 npm start"
fi

echo ""
echo "=== Deployment Complete ==="
echo ""
echo "Next steps:"
echo "1. Update Caddy configuration on the gateway machine (192.168.1.19)"
echo "   - Copy deploy/Caddyfile.new to the gateway"
echo "   - Run: caddy reload --config /path/to/Caddyfile"
echo ""
echo "2. Verify the services:"
echo "   - alfred.kour.me should show WordPress"
echo "   - alfstudio.kour.me should show Alfred Studio (port 8789)"
echo "   - autotrade.kour.me should show AutoTrade (port 8787)"
echo ""
echo "3. Check service status:"
echo "   - nginx: sudo systemctl status nginx"
echo "   - alfred-web: sudo systemctl status alfred-web"
echo "   - autotrade: tmux attach -t autotrade"
