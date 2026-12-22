import { rules } from "@/config/rules";

export interface Guide {
  slug: string;
  title: string;
  summary: string;
  href: string;
  action: string;
  steps: string[];
  troubleshooting: string;
}

export function getGuides(): Guide[] {
  const immediate = rules.verification.mode === "post_then_dispute";
  return [
    {
      slug: "getting-started", title: "Get signed in and ready to play",
      summary: "Demo access, real accounts, and player approval.", href: "/login", action: "Go to sign in",
      steps: [
        "On the demo, enter the passcode you were given and choose a player. All matches and rankings there are invented; no email is sent. Don't use another person's identity on the real site.",
        "On the real site, use the Discourse sign-in flow with your own account. You must belong to the OhioAgainstTheWorld group on the board.",
        "Read any status notice at the top of the page. New sign-ups need Commissioner approval once the fee is in. Pending, declined, or inactive players can look around but cannot post challenges or report results.",
        "Open your username in the top bar to set up your profile. Use Sign out when you finish, especially on a shared device.",
      ],
      troubleshooting: "Can't get in, missing from the demo picker, or waiting for approval? Message the Commissioner on Discourse. Don't send passwords or the demo passcode in a bug report.",
    },
    {
      slug: "challenge", title: "Challenge someone",
      summary: "Choose the stakes, pick the players, and send it.", href: "/challenges", action: "Open Challenges",
      steps: [
        ...(rules.requireChallenge ? ["Post your challenge on Discourse and @tag the opponent first. Copy that post's link; you will need it in the form."] : []),
        "Open Challenges, then Post a challenge. Under What's on the line, choose Just a ranked match or an available belt. A held belt automatically selects its holders as your opponents.",
        "Choose the match type if offered. For a team match, pick your partner and any opponents requested. For a tag title, select Best ball or Alternate shot under Format.",
        rules.requireChallenge ? "Paste the Discourse link and enter the date you posted it." : "Already posted it on the board? is optional. Expand it to add your Discourse link and posting date if you have them.",
        "Press Post challenge. Look for the success notice and find it under Waiting for an answer. You can copy the supplied text into the Discourse thread; the site does not post it there for you.",
        "Wait for acceptance before treating it as an accepted challenge. Arrange the course and time with the other players directly.",
      ],
      troubleshooting: "If a player is missing, they may not be approved yet. If the form rejects a belt challenge, read the error and check with the Commissioner rather than posting a duplicate.",
    },
    {
      slug: "respond", title: "Accept, decline, or withdraw a challenge",
      summary: "Find challenges waiting on you and see what happens next.", href: "/challenges", action: "Review challenges",
      steps: [
        "Open Challenges. The number beside Challenges in the top bar counts challenges waiting on your answer.",
        "Find the match under Waiting on you. Check the players, format, belt, and linked post before choosing Accept or Decline.",
        "After accepting, find the match under Accepted, waiting for a result. Arrange and play the match, then use Report the result.",
        "To cancel an open challenge you sent, find it under Waiting for an answer and press Withdraw. You cannot withdraw somebody else's challenge.",
        "Use Recent to see challenges that are no longer open or accepted. If plans change after acceptance, ask the Commissioner for help.",
      ],
      troubleshooting: "No buttons? Check that you are signed in as the right player. A response may be rejected by the current challenge rules; the error message explains what needs attention.",
    },
    {
      slug: "report", title: "Report a match result",
      summary: "Singles, team matches, title matches, and scorecard uploads.", href: "/report", action: "Report a result",
      steps: [
        "Check Report first to make sure somebody hasn't already submitted this match. Only one player needs to report it.",
        "If you played an accepted challenge, choose it under From an accepted challenge, or follow Report the result from Challenges. The players and stakes are already attached.",
        ...(!rules.requireChallenge ? ["For a match without an accepted challenge, use Who did you play? (or Or any other match). Choose Singles or Tag team, then your opponent and any other players requested."] : []),
        "Select who won or Halved. On the quick form, I won / We won is from your own side's perspective. On an accepted challenge, read the displayed player names carefully.",
        "On the quick form, mark the belt checkbox only if that belt really was on the line. Title matches need a scorecard photo. A tag title also needs its format selected.",
        "Check the date played. On the quick form, open More details to change it from today or add the margin (such as 2&1 or 1 up), course, or forfeit. Do not use a forfeit to represent a normal played loss.",
        "Submit the form and check the success notice. If offered, copy the result text into Discourse yourself. If validation fails, fix the highlighted fields and choose the scorecard photo again.",
        immediate ? `The result counts immediately. The other side has ${rules.verification.disputeDays} days to dispute it.` : "The result waits for everyone in the match to confirm it before points post. Look under Waiting on others for missing confirmations.",
      ],
      troubleshooting: "Don't submit again to fix a wrong result. Ask the Commissioner to correct it. If upload fails, check the error; the photo picker accepts JPEG, PNG, WebP, and HEIC.",
    },
    {
      slug: "review-results", title: immediate ? "Check or dispute a result" : "Check and confirm a result",
      summary: "What to do when somebody reports your match incorrectly.", href: "/report", action: "Review your results",
      steps: immediate ? [
        "Open Report and scroll to Your recent results. Check the players, winner, margin, date, and title stakes.",
        "If it is correct, you do not need to confirm it. It already counts.",
        `If the other side reported it incorrectly, open Not right? Dispute it before the displayed deadline (${rules.verification.disputeDays} days under the current rules).`,
        "Explain the issue in What is wrong? and press Send to the Commissioner. Give enough detail to identify the correction needed.",
        "The result stays posted, including its points and belt effect, until the Commissioner rules. Check back for Disputed or Ruled: stands status.",
      ] : [
        "Open Report and find Waiting on you.",
        "Review the players, winner, margin, date, and belt. If everything is right, press Yes, that's right.",
        "If it is wrong, do not confirm it. Message the Commissioner with the match details and the correction needed.",
        "Points post once everyone in the match confirms. Waiting on others lists the players whose confirmation is still missing.",
      ],
      troubleshooting: "No dispute option? You may be the reporter, outside the deadline, or looking at a result that cannot be disputed here. Contact the Commissioner; don't create a replacement match.",
    },
    {
      slug: "belts-rankings", title: "Read the belt board and rankings",
      summary: "Find the holders, check deadlines, and understand your points.", href: "/rankings", action: "Open Rankings",
      steps: [
        "Open Belts for the current holders and World defense deadline. A vacant belt has no current holder. Talk to the Commissioner if a defense needs an extension; don't assume one was granted.",
        "Open Rankings for the league table. W-L-H means wins, losses, and halved matches. Read the counting note at the top and rules notes at the bottom for the active scoring setup.",
        "Use a region filter to narrow the list. Rank numbers remain league-wide; filtering doesn't give you a new regional rank.",
        "Expand a player's name to see the points breakdown: match results, individual scoring lines, and any reset or exclusion notes.",
        "Check Not ranked yet for players with no matches, too few matches, or inactivity under the active rules. A recorded match doesn't always earn points; use the breakdown before assuming the total is wrong.",
      ],
      troubleshooting: "If a total or holder looks wrong, send the Commissioner the match details and what the breakdown shows. Don't report another result just to adjust your points.",
    },
    {
      slug: "profile", title: "Set up email and display preferences",
      summary: "Confirm your notification address, change themes, or stop email.", href: "/profile", action: "Open your profile",
      steps: [
        "Click your @username in the top bar to open Your profile.",
        "Enter an optional Email for notifications and press Save. On the real site, open the confirmation link sent to that address while signed in. Notifications wait until the address is confirmed.",
        "If needed, use Send the confirmation email again. Check your spam folder too. The demo sends no email, so you cannot confirm an address there.",
        "Choose Match my device, Light, or Dark and press Save. The Light / Dark buttons in the top bar are a shortcut.",
        "To stop notifications, clear the email field and Save. For changes to your player identity, home region, or handicap record, contact the Commissioner.",
      ],
      troubleshooting: "Still not getting email on the real site after confirmation? Tell the Commissioner. Never send your email password; the site doesn't need it.",
    },
  ];
}
