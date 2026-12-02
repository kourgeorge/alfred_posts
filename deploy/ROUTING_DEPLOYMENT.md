# Routing Configuration Deployment Guide

## Overview

This guide explains how to deploy the updated routing configuration that separates:
- **alfred.kour.me** → WordPress (port 80)
- **alfstudio.kour.me** → Alfred Studio (port 8789)
- **autotrade.kour.me** → AutoTrade (port 8787)

## Files Created

### Configuration Files
1. `Caddyfile.new` - Updated Caddy configuration for gateway machine
2. `nginx-alfred.conf` - nginx config for WordPress (alfred.kour.me)
3. `nginx-alfstudio.conf` - nginx config for Alfred Studio (alfstudio.kour.me)
4. `nginx-autotrade.conf` - nginx config for AutoTrade (autotrade.kour.me)
5. `alfred-web.service` - Updated systemd service (port changed to 8789)
6. `deploy-routing.sh` - Automated deployment script

### Documentation
- `docs/routing-plan.md` - Detailed routing architecture and implementation plan

## Deployment Steps

### Part 1: Deploy on 192.168.1.77 (Ubuntu Server)

1. **Navigate to the deploy directory:**
   ```bash
   cd /home/george/repositories/alfred_posts/deploy
   ```

2. **Run the deployment script:**
   ```bash
   ./deploy-routing.sh
   ```

   This script will:
   - Backup existing nginx configurations
   - Install new nginx configs for all three domains
   - Test nginx configuration
   - Reload nginx
   - Update alfred-web service to use port 8789

3. **Verify nginx is running:**
   ```bash
   sudo systemctl status nginx
   sudo nginx -t
   ```

4. **Check Alfred Studio service:**
   ```bash
   sudo systemctl status alfred-web
   # If not running, start it:
   sudo systemctl start alfred-web
   ```

5. **Verify AutoTrade is running:**
   ```bash
   tmux attach -t autotrade
   # Press Ctrl+B then D to detach without stopping
   ```

### Part 2: Deploy on Gateway Machine (Windows with Caddy)

1. **Copy the new Caddyfile:**
   - Transfer `Caddyfile.new` to your Windows gateway machine
   - Backup your current Caddyfile
   - Replace it with the new configuration

2. **Reload Caddy:**
   ```powershell
   caddy reload --config C:\path\to\Caddyfile
   ```

   Or if Caddy is running as a service:
   ```powershell
   caddy reload
   ```

3. **Check Caddy status:**
   ```powershell
   caddy validate --config C:\path\to\Caddyfile
   ```

## Verification

### Test Each Domain

1. **Test WordPress (alfred.kour.me):**
   ```bash
   curl -I https://alfred.kour.me
   # Should return 200 OK with WordPress headers
   ```

2. **Test Alfred Studio (alfstudio.kour.me):**
   ```bash
   curl -I https://alfstudio.kour.me
   # Should return 200 OK from Alfred Studio
   ```

3. **Test AutoTrade (autotrade.kour.me):**
   ```bash
   curl -I https://autotrade.kour.me
   # Should return 200 OK from AutoTrade
   ```

### Check Service Ports

On 192.168.1.77:
```bash
# Should show services on correct ports
sudo ss -tlnp | grep -E ':(80|8787|8789)'
```

Expected output:
- Port 80: nginx
- Port 8787: node (AutoTrade)
- Port 8789: node (Alfred Studio)

## Troubleshooting

### nginx Configuration Issues

If nginx fails to reload:
```bash
# Check detailed error
sudo nginx -t

# View nginx error log
sudo tail -f /var/log/nginx/error.log

# Restore backup if needed
sudo cp /etc/nginx/sites-available/alfred.backup.* /etc/nginx/sites-available/alfred
sudo systemctl reload nginx
```

### Alfred Studio Not Starting

If Alfred Studio fails to start on port 8789:
```bash
# Check what's using the port
sudo lsof -i :8789

# Check service logs
sudo journalctl -u alfred-web -n 50 --no-pager

# Manually start for testing
cd /home/george/repositories/alfred_posts
PORT=8789 npm start
```

### AutoTrade Issues

If AutoTrade is not responding:
```bash
# Check if it's running
ps aux | grep node | grep 8787

# Attach to tmux session
tmux attach -t autotrade

# Restart if needed (in tmux)
# Ctrl+C to stop, then:
npm run dev:engine+web
```

### Caddy Issues

If Caddy fails to reload:
```powershell
# Check configuration
caddy validate --config C:\path\to\Caddyfile

# View Caddy logs
caddy run --config C:\path\to\Caddyfile
```

## Rollback Procedure

### On 192.168.1.77

1. **Restore nginx configuration:**
   ```bash
   sudo cp /etc/nginx/sites-available/alfred.backup.* /etc/nginx/sites-available/alfred
   sudo rm /etc/nginx/sites-enabled/alfstudio
   sudo rm /etc/nginx/sites-enabled/autotrade
   sudo systemctl reload nginx
   ```

2. **Revert Alfred Studio port:**
   ```bash
   # Edit the service file to use port 8787
   sudo systemctl stop alfred-web
   # Update STUDIO_PORT=8787 in the service file
   sudo systemctl daemon-reload
   sudo systemctl start alfred-web
   ```

### On Gateway Machine

1. **Restore previous Caddyfile:**
   ```powershell
   # Copy backup back
   caddy reload --config C:\path\to\Caddyfile.backup
   ```

## Post-Deployment Checklist

- [ ] nginx is running and serving all three domains
- [ ] Alfred Studio is accessible on alfstudio.kour.me
- [ ] WordPress is accessible on alfred.kour.me
- [ ] AutoTrade is accessible on autotrade.kour.me
- [ ] All services are using correct ports (80, 8787, 8789)
- [ ] HTTPS certificates are working via Caddy
- [ ] No port conflicts exist
- [ ] Services restart correctly after reboot

## Notes

- Gateway IP is 192.168.1.19 (update nginx configs if different)
- All HTTPS termination is handled by Caddy on the gateway
- nginx on 192.168.1.77 only handles HTTP on port 80
- AutoTrade runs in tmux session named "autotrade"
- Alfred Studio can run as systemd service or manually

## Support

For issues or questions:
1. Check service logs: `sudo journalctl -u alfred-web -n 100`
2. Check nginx logs: `sudo tail -f /var/log/nginx/error.log`
3. Verify port usage: `sudo ss -tlnp | grep -E ':(80|8787|8789)'`
4. Review this documentation and the detailed plan in `docs/routing-plan.md`
