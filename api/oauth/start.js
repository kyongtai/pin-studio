
import crypto from "node:crypto";
import {
  redirectUri,
  setState,
  baseUrl
} from "../_lib.js";

export default function(req, res) {
  if (
    !process.env.PINTEREST_APP_ID ||
    !process.env.PINTEREST_APP_SECRET ||
    !baseUrl()
  ) {
    return res.status(500).send(
      "Set Pinterest credentials and APP_URL in Vercel."
    );
  }

  const st = crypto.randomBytes(24).toString("hex");

  setState(res, st);

  const q = new URLSearchParams({
    client_id: process.env.PINTEREST_APP_ID,
    redirect_uri: redirectUri(),
    response_type: "code",

    // Pinterest OAuth permissions
    scope: [
      "boards:read",
      "boards:write",
      "pins:read",
      "pins:write",
      "user_accounts:read"
    ].join(","),

    state: st
  });

  res.writeHead(302, {
    Location: `https://www.pinterest.com/oauth/?${q}`
  });

  res.end();
}
