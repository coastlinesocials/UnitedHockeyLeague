// Pure decisions. Never overwrite or lift an unrelated manual Discord sanction.
export function muteAction(desired:number|null,current:number|null,owned:number|null,pending:number|null):'apply'|'lift'|'preserve'|'matched'|'none' {
  const ours=current!==null&&(current===owned||current===pending);
  if(current!==null&&!ours)return 'preserve';
  if(desired===null)return ours?'lift':'none';
  if(current===desired)return 'matched';
  return 'apply';
}
export function banAction(desired:boolean,current:{reason?:string|null}|null,marker:string|null,memberPresent:boolean):'ban'|'unban'|'preserve'|'matched'|'missing'|'none' {
  if(current){
    if(!marker||current.reason!==marker)return 'preserve';
    return desired?'matched':'unban';
  }
  if(!desired)return 'none';
  return memberPresent?'ban':'missing';
}
