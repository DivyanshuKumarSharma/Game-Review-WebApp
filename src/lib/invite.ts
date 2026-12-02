/** Accepts a whole invite link or just the 12-character code. */
export function extractInviteCode(input: string) {
  const match = input.trim().match(/(?:\/join\/)?([0-9a-fA-F]{12})\/?$/);
  return match ? match[1].toLowerCase() : input.trim();
}

export function inviteLink(code: string, origin = window.location.origin) {
  return `${origin}/join/${code}`;
}
