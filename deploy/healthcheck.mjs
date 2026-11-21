// Used by the Quadlet HealthCmd. No curl/wget in the slim image.
const res = await fetch("http://127.0.0.1:3000/healthz").catch(() => null);
process.exit(res?.ok ? 0 : 1);
