export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { startMailTick } = await import("./mail/tick");
  startMailTick();
}
