/** The service worker. The extension needs very little from it: default settings on install. */
chrome.runtime.onInstalled.addListener(async (details) => {
  if (details.reason !== "install") return;
  const had = await chrome.storage.sync.get(["autoJson", "language", "openIn"]);
  await chrome.storage.sync.set({ autoJson: had.autoJson ?? true, language: had.language ?? "auto", openIn: had.openIn ?? "tab" });
});
