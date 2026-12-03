// Sends browser errors to the backend (POST /api/client-logs) so they appear in logs/error.log.
// Never throws and never blocks the page; also keeps the console.error for local debugging.
const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api";

let recent = [];
const isDuplicate = (key) => {
  const now = Date.now();
  recent = recent.filter((r) => now - r.at < 10000);
  if (recent.some((r) => r.key === key)) return true;
  recent.push({ key, at: now });
  return false;
};

export const reportClientError = (error, { source = "app", context } = {}) => {
  try {
    console.error(`[${source}]`, error);
    if (typeof window === "undefined") return;

    const message = error?.message || (typeof error === "string" ? error : "Unknown error");
    // API errors are already logged by the server; still report them with the server's reply for context
    const apiMessage = error?.response?.data?.message;
    if (isDuplicate(`${source}|${message}`)) return;

    let token = null;
    try { token = localStorage.getItem("token"); } catch { /* storage blocked */ }

    fetch(`${API_URL}/client-logs`, {
      method: "POST",
      keepalive: true,
      credentials: "include",
      headers: { "Content-Type": "application/json", ...(token && { Authorization: `Bearer ${token}` }) },
      body: JSON.stringify({
        message: apiMessage ? `${message} (server said: ${apiMessage})` : message,
        stack: error?.stack,
        page: window.location.pathname,
        source,
        context,
      }),
    }).catch(() => {});
  } catch {
    // reporting must never break the page
  }
};
