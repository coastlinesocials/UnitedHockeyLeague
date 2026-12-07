export type NicknameProfile={discord_id:string;gamertag:string|null;platform:string|null;xbox_gt:string|null;psn_id:string|null};

// The locked main identity takes precedence over a secondary ID on the same platform.
// The Xbox identity wins when both platforms are present.
export function desiredNickname(row: NicknameProfile): string | null {
  const main=(row.gamertag||'').trim(),platform=(row.platform||'').toLowerCase();
  const xbox=(platform==='xbox'?main:'')||(row.xbox_gt||'').trim();
  const psn=(platform==='playstation'?main:'')||(row.psn_id||'').trim();
  return xbox||psn||main||null;
}
export function validNickname(name: string): boolean {
  return name.length>=1&&name.length<=32&&!/[\x00-\x1f\x7f-\x9f]/.test(name);
}
