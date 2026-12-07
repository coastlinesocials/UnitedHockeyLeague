export function matchesCampaignRoles(memberRoles:ReadonlySet<string>,include:string[],exclude:string[]):boolean {
  return include.every(id=>memberRoles.has(id))&&!exclude.some(id=>memberRoles.has(id));
}
export function validRoleSelection(include:string[],exclude:string[],available:ReadonlySet<string>,guildId:string):boolean {
  const selected=[...include,...exclude];
  return selected.length>=1&&selected.length<=20&&selected.every(id=>id!==guildId&&available.has(id))&&!include.some(id=>exclude.includes(id));
}
