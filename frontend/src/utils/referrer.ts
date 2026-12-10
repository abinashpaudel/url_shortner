/** "https://www.twitter.com" -> "twitter.com" for compact axis labels. */
export function shortReferrer(referrer: string): string {
  return referrer.replace(/^https?:\/\//, '').replace(/^www\./, '');
}
