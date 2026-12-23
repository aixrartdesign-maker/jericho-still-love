#!/bin/bash
# Join the client source parts into the single file the page loads.
set -e
cd "$(dirname "$0")"
cat a.js l.js t.js b1.js b2.js c.js d.js e.js r.js p.js m.js n.js h.js k.js f.js > ../public/client.js
node --check ../public/client.js
echo "client.js: $(wc -l < ../public/client.js) lines"
