# Domain Routing Plan for kour.me Services

## Current Problem
All three domains (alfred.kour.me, alfstudio.kour.me, autotrade.kour.me) currently route to port 8787, causing conflicts.

## Target Architecture

### Services on 192.168.1.77
1. **WordPress** - Port 80 (nginx serving /var/www/wordpress)
2. **Alfred Studio** - Port 8789 (alfred_posts project, needs to be moved from 8787)
3. **AutoTrade** - Port 8787 (AutoPM project, currently running in tmux)

### Domain Routing
- `alfred.kour.me` → WordPress (192.168.1.77:80)
- `alfstudio.kour.me` → Alfred Studio (192.168.1.77:8789)
- `autotrade.kour.me` → AutoTrade (192.168.1.77:8787)

## Implementation Steps

### 1. Update Caddy Configuration (Gateway Machine)

**File:** Caddyfile on Windows gateway machine

```caddy
# Alfred - WordPress site
alfred.kour.me {
    reverse_proxy 192.168.1.77:80
}

# Alfred Studio - Social media automation
alfstudio.kour.me {
    reverse_proxy 192.168.1.77:8789
}

# AutoTrade - Trading automation
autotrade.kour.me {
    reverse_proxy 192.168.1.77:8787
}
```

### 2. Update nginx Configuration on 192.168.1.77

**File:** `/etc/nginx/sites-available/alfred` (or create new configs)

#### a. WordPress Configuration (alfred.kour.me)
```nginx
server {
    listen 80;
    listen [::]:80;
    server_name alfred.kour.me;
    
    root /var/www/wordpress;
    index index.php index.html index.htm;
    
    location / {
        try_files $uri $uri/ /index.php?$args;
    }
    
    location ~ \.php$ {
        include snippets/fastcgi-php.conf;
        fastcgi_pass unix:/var/run/php/php8.1-fpm.sock;
        fastcgi_param SCRIPT_FILENAME $document_root$fastcgi_script_name;
        include fastcgi_params;
    }
    
    location ~ /\.ht {
        deny all;
    }
}
```

#### b. Alfred Studio Configuration (alfstudio.kour.me)
```nginx
map $realip_remote_addr $alfred_proto {
    default $scheme;
    192.168.1.19 $http_x_forwarded_proto;  # Gateway IP
}

server {
    listen 80;
    listen [::]:80;
    server_name alfstudio.kour.me;
    
    client_max_body_size 5m;
    
    location / {
        proxy_pass http://127.0.0.1:8789;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-Proto $alfred_proto;
    }
}
```

#### c. AutoTrade Configuration (autotrade.kour.me)
```nginx
server {
    listen 80;
    listen [::]:80;
    server_name autotrade.kour.me;
    
    client_max_body_size 5m;
    
    location / {
        proxy_pass http://127.0.0.1:8787;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-Proto $http_x_forwarded_proto;
    }
}
```

### 3. Update Alfred Studio Port Configuration

**File:** `/home/george/repositories/alfred_posts/.env` or startup script

Change the port from 8787 to 8789:
```bash
PORT=8789
```

Or update the startup command in the systemd service or tmux session.

### 4. Restart Services

#### On Gateway Machine (Windows)
```powershell
# Reload Caddy configuration
caddy reload --config C:\path\to\Caddyfile
```

#### On 192.168.1.77 (Ubuntu)
```bash
# Test nginx configuration
sudo nginx -t

# Reload nginx
sudo systemctl reload nginx

# Restart Alfred Studio with new port
# If using systemd:
sudo systemctl restart alfred-web

# If using tmux manually:
# Stop the current session and restart with PORT=8789
```

## Verification Steps

1. **Test WordPress:**
   ```bash
   curl -I https://alfred.kour.me
   # Should return 200 OK with WordPress headers
   ```

2. **Test Alfred Studio:**
   ```bash
   curl -I https://alfstudio.kour.me
   # Should return 200 OK from port 8789
   ```

3. **Test AutoTrade:**
   ```bash
   curl -I https://autotrade.kour.me
   # Should return 200 OK from port 8787
   ```

## Rollback Plan

If issues occur:

1. **Caddy:** Revert to previous Caddyfile and reload
2. **nginx:** Restore previous configs from `/etc/nginx/sites-available/`
3. **Alfred Studio:** Change port back to 8787 and restart

## Notes

- Gateway IP is assumed to be 192.168.1.19 (update if different)
- All HTTPS is handled by Caddy on the gateway
- nginx on 192.168.1.77 only handles HTTP on port 80
- AutoTrade is already running on 8787 in tmux session
- Alfred Studio needs to be reconfigured to use port 8789

## Current Status

- ✅ Services identified and mapped
- ⏳ Caddy configuration needs update
- ⏳ nginx configuration needs update
- ⏳ Alfred Studio port needs change
- ⏳ Services need restart
- ⏳ Verification needed
