// api/keepalive.js
// Weekly Redis touch so the free-tier Upstash KV is not archived for inactivity.
// Vercel Cron: Monday 14:00 UTC. Uses SET+GET (PING does not count as activity).

const { touchKeepalive } = require("../lib/db");

function isAuthorized(req) {
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret) {
    return req.headers.authorization === `Bearer ${cronSecret}`;
  }
  return req.headers["x-vercel-cron"] === "1";
}

module.exports = async (req, res) => {
  if (req.method !== "GET" && req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  if (!isAuthorized(req)) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  try {
    const lastTouch = await touchKeepalive();
    console.log("[keepalive] Redis touched at", lastTouch);
    return res.status(200).json({ ok: true, lastTouch });
  } catch (error) {
    console.error("[keepalive] Redis touch failed:", error.message);
    return res.status(500).json({ error: "Keepalive failed." });
  }
};
