export type DesiredMember={discord_id:string;staff:boolean;participant:boolean;owner:boolean;management:boolean;teams:number[]};
export function desiredKeys(row:DesiredMember):Set<string>{
 const keys=new Set<string>();
 if(row.staff)keys.add('role:staff');
 if(row.participant)keys.add('role:participant');
 if(row.owner)keys.add('role:owner');
 if(row.management)keys.add('role:management');
 for(const id of row.teams)keys.add('role:team:'+id);
 return keys;
}

