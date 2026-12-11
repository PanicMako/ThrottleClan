// Small display helpers shared by screens.

/** Words for a 0–100 twistiness score (web: PlanView.twistLabel). */
export function twistLabel(score: number) {
  if (score < 20) return 'Mostly straight';
  if (score < 40) return 'Some bends';
  if (score < 60) return 'Twisty';
  if (score < 78) return 'Very twisty';
  return 'Mountain pass heaven';
}
