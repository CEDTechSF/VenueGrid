const fs = require('fs');
const path = require('path');
const fetch = require('node-fetch');

const configPath = path.join(__dirname, '..', 'config', 'default-admins.json');
if (!fs.existsSync(configPath)) { console.error('Config not found:', configPath); process.exit(2); }
let admins = JSON.parse(fs.readFileSync(configPath, 'utf8'));
// normalize legacy formats: allow array of emails or array of { name, email }
admins = admins.map(a => {
  if (!a) return null;
  if (typeof a === 'string') return { email: a, name: null };
  if (typeof a === 'object') return { email: a.email, name: a.name || null };
  return null;
}).filter(Boolean);

const API_URL = 'http://localhost:3000/api/dev/promote-admin';

async function promote(email) {
  try {
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email })
    });
    const data = await res.json().catch(()=>null);
    if (res.ok) {
      console.log(`Promoted: ${email}`);
      return true;
    } else {
      console.warn(`Promote failed for ${email}:`, data && data.error ? data.error : res.status);
      return false;
    }
  } catch (err) {
    console.error(`Error promoting ${email}:`, err.message);
    return false;
  }
}

async function registerUser(email, name) {
  try {
    const payload = { email };
    if (name) payload.name = name;
    // if no name provided, use local-part
    if (!payload.name) payload.name = String(email).split('@')[0];
    const res = await fetch('http://localhost:3000/api/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (res.ok) {
      console.log(`Registered user: ${email}`);
      return true;
    }
    const data = await res.json().catch(()=>null);
    if (res.status === 409) {
      console.log(`User already exists: ${email}`);
      return true;
    }
    console.warn(`Failed to register ${email}:`, data && data.error ? data.error : res.status);
    return false;
  } catch (err) {
    console.error(`Error registering ${email}:`, err.message);
    return false;
  }
}

(async () => {
  for (const entry of admins) {
    const email = entry.email;
    const name = entry.name;
    if (!email) continue;
    let ok = await promote(email);
    if (!ok) {
      // try to create the user then promote again
      const created = await registerUser(email, name);
      if (created) {
        ok = await promote(email);
        if (!ok) console.error(`Promote still failed for ${email} after register`);
      }
    }
  }
})();
