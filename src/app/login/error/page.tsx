const MESSAGES: Record<string, { title: string; body: string }> = {
  not_member: {
    title: "Not in the club",
    body: "You're signed in to the board, but you're not in the OhioAgainstTheWorld group. Join the group on the board, then sign in here to sign up.",
  },
  expired: {
    title: "That login timed out",
    body: "The sign-in took too long, or was started in another tab. Start again.",
  },
  bad_response: {
    title: "Sign-in failed",
    body: "The response from the board didn't check out. Try again, and tell the Commissioner if it keeps happening.",
  },
  lookup_failed: {
    title: "Couldn't check your membership",
    body: "The board didn't answer. Try again in a minute.",
  },
  signed_out: { title: "Signed out", body: "See you on the first tee." },
};

export default async function LoginError({ searchParams }: { searchParams: Promise<{ reason?: string }> }) {
  const { reason } = await searchParams;
  const msg = MESSAGES[reason ?? ""] ?? MESSAGES.bad_response!;
  return (
    <main>
      <header className="hero">
        <p className="kicker">Ohio Against The World</p>
        <h1 style={{ fontSize: "clamp(2rem, 8vw, 4rem)" }}>{msg.title}</h1>
        <p className="tag">{msg.body}</p>
        <p><a className="button" href="/login">Sign in with the board</a></p>
      </header>
    </main>
  );
}
