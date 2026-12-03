"use strict";

const stillwater = "https://stillwater-budget-b16d.violeteel23.chatgpt.site";
const query = new URLSearchParams(location.hash.slice(1));
const nonce = query.get("nonce");
const returnKey = query.get("key");
const sameTab = /^[a-f\d]{64}$/.test(returnKey || "");
const start = query.get("start");
const end = query.get("end");
const status = document.getElementById("status");
const share = document.getElementById("share");
const signin = document.getElementById("signin");
const parentWindow = window.opener;
const isDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value || "");

if ((sameTab || parentWindow) && /^[a-f\d-]{36}$/.test(nonce || "") && isDate(start) && isDate(end)) {
  status.textContent = `Share budget totals for ${start} through ${end}, plus the current cash balance of your selected accounts, with Stillwater Budget.`;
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
      if (sameTab) {
        const key = await crypto.subtle.importKey("raw", Uint8Array.from(returnKey.match(/../g), hex => parseInt(hex, 16)), "AES-GCM", false, ["encrypt"]);
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const plaintext = new TextEncoder().encode(JSON.stringify(summary));
        const payload = new Uint8Array(await crypto.subtle.encrypt({name: "AES-GCM", iv}, key, plaintext));
        const encode = bytes => Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
        const result = new URLSearchParams({sync: nonce, iv: encode(iv), payload: encode(payload)});
        location.replace(stillwater + "/#" + result);
        return;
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
