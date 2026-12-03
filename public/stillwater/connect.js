"use strict";

const stillwater = "https://stillwater-budget-b16d.violeteel23.chatgpt.site";
const query = new URLSearchParams(location.hash.slice(1));
const nonce = query.get("nonce");
const start = query.get("start");
const end = query.get("end");
const status = document.getElementById("status");
const share = document.getElementById("share");
const signin = document.getElementById("signin");
const parentWindow = window.opener;
const isDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value || "");

if (parentWindow && /^[a-f\d-]{36}$/.test(nonce || "") && isDate(start) && isDate(end)) {
  status.textContent = `Share recorded income and expense totals from ${start} through ${end} with Stillwater Budget.`;
  share.hidden = false;
  share.addEventListener("click", async () => {
    share.disabled = true;
    signin.hidden = true;
    try {
      const params = new URLSearchParams({start, end});
      const response = await fetch("/api/budget/stillwater?" + params, {cache: "no-store"});
      const summary = await response.json();
      if (!response.ok) {
        signin.hidden = response.status !== 401 && response.status !== 403;
        throw new Error(summary.error || "Unable to load budget totals.");
      }
      parentWindow.postMessage({type: "stillwater-budget-summary", nonce, summary}, stillwater);
      status.textContent = "Totals sent to Stillwater Budget. You can close this window.";
      window.close();
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : "Unable to share budget totals.";
      share.disabled = false;
    }
  });
}
