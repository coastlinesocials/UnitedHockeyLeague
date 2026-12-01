import type { APIEmbed } from 'discord.js';
const base='https://raw.githubusercontent.com/coastlinesocials/UnitedHockeyLeague/main/site/';
const leagueLogo=base+'logo.jpg';
const teamSlugs=new Set(["anaheim-ducks","boston-bruins","buffalo-sabres","calgary-flames","carolina-hurricanes","chicago-blackhawks","colorado-avalanche","columbus-blue-jackets","dallas-stars","detroit-red-wings","edmonton-oilers","florida-panthers","los-angeles-kings","minnesota-wild","montreal-canadiens","nashville-predators","new-jersey-devils","new-york-islanders","new-york-rangers","ottawa-senators","philadelphia-flyers","pittsburgh-penguins","san-jose-sharks","seattle-kraken","st-louis-blues","tampa-bay-lightning","toronto-maple-leafs","utah-mammoth","vancouver-canucks","vegas-golden-knights","washington-capitals","winnipeg-jets"]);
function logo(name:string){const slug=name.toLowerCase().replaceAll('.','').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');return teamSlugs.has(slug)?base+'logos/'+slug+'.png':leagueLogo;}
const colors:Record<string,number>={trade:0x3696d8,draft:0xe3b341,bid:0x2ba77b,waiver:0xe08a39,management:0x8467ce,roster:0x3696d8};
// Discord permits one thumbnail per embed. Two equally prominent team cards
// in a single message avoid shrinking either team logo into an author icon.

// Bold exact known names and titles, avoiding partial matches and nested Markdown.
function emphasize(body:string,p:{player?:string;teams?:string[];roles?:Array<string|null>}){
 const terms=[...new Set([p.player,...(p.teams||[]),...(p.roles||[])].filter((x):x is string=>typeof x==='string'&&x.length>0))].sort((a,b)=>b.length-a.length);
 if(!terms.length)return body;
 const pattern=terms.map(t=>t.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|');
 return body.replace(new RegExp('(?<![\\p{L}\\p{N}])(?:'+pattern+')(?![\\p{L}\\p{N}])','gu'),m=>'**'+m.replace(/([\\*_~\x60|])/g,'\\$1')+'**');
}

export function transactionEmbeds(title:string,body:string,presentation:unknown,createdAt?:string):APIEmbed[]{
 const p=(presentation||{}) as {type?:string;teams?:string[];received?:string[];preview?:boolean;reference?:number;player?:string;roles?:Array<string|null>};
 const teams=Array.isArray(p.teams)?p.teams.filter(t=>typeof t==='string'):[];
 const color=colors[p.type||'']??0x3696d8;
 const footer={text:p.preview?'PREVIEW ONLY • No actual transaction':'Official League Transaction'+(p.reference?' • Trade #'+p.reference:''),icon_url:leagueLogo};
 const timestamp=createdAt||new Date().toISOString();
 if(p.type==='trade'&&teams.length>=2&&Array.isArray(p.received)){
   return teams.slice(0,2).map((name,i):APIEmbed=>({
     color,
     ...(i===0?{author:{name:'UNITED HOCKEY LEAGUE • SEASON 9',icon_url:leagueLogo},title:(p.preview?'[TEST] ':'')+'TRADE ANNOUNCEMENT',description:emphasize(body,p).slice(0,1000)}:{}),
     thumbnail:{url:logo(name)},
     fields:[{name:name+' receives',value:(p.received![i]||'No assets').split('\n').map(s=>'• '+s).join('\n').slice(0,1024),inline:false}],
     ...(i===1?{footer,timestamp}:{})
   }));
 }
 return [{title:(p.preview?'[TEST] ':'')+title.toUpperCase().slice(0,220),description:emphasize(body,p).slice(0,1800),color,author:{name:'UNITED HOCKEY LEAGUE • SEASON 9',icon_url:leagueLogo},thumbnail:{url:teams[0]?logo(teams[0]):leagueLogo},footer,timestamp}];
}

export function customEmbed(title:string,body:string,style:unknown):APIEmbed{
 const s=(style||{}) as {color?:string;author?:string;footer?:string;thumbnail?:string;image?:string;timestamp?:boolean;fields?:{name:string;value:string;inline?:boolean}[]};
 const color=typeof s.color==='string'&&/^#[0-9a-f]{6}$/i.test(s.color)?parseInt(s.color.slice(1),16):0x5bb4f0;
 const e:APIEmbed={title:title.slice(0,256),description:body.slice(0,4000),color};
 if(s.author)e.author={name:s.author.slice(0,256),icon_url:leagueLogo};
 if(s.footer)e.footer={text:s.footer.slice(0,1024),icon_url:leagueLogo};
 if(s.thumbnail==='uhl')e.thumbnail={url:leagueLogo};
 else if(s.thumbnail&&teamSlugs.has(s.thumbnail))e.thumbnail={url:base+'logos/'+s.thumbnail+'.png'};
 if(s.image&&/^https:\/\/[^\s]+$/.test(s.image))e.image={url:s.image};
 if(s.timestamp)e.timestamp=new Date().toISOString();
 let remaining=6000-(e.title?.length||0)-(e.description?.length||0)-(e.author?.name.length||0)-(e.footer?.text.length||0);
 e.fields=[];
 for(const f of (Array.isArray(s.fields)?s.fields:[]).slice(0,5)){
  const name=String(f.name||'').slice(0,256),value=String(f.value||'').slice(0,1024);
  if(!name||!value)continue;
  if(name.length+value.length>remaining)throw new Error('Embed exceeds Discord 6000-character total');
  remaining-=name.length+value.length;
  e.fields.push({name,value,inline:f.inline===true});
 }
 return e;
}
export function dmEmbed(title:string,body:string,presentation:unknown,createdAt?:string):APIEmbed{
 const p=(presentation||{}) as {type?:string;teams?:string[]};
 return {title:title.slice(0,256),description:body.slice(0,4000),color:colors[p.type||'']??0x5bb4f0,author:{name:'UNITED HOCKEY LEAGUE • SEASON 9',icon_url:leagueLogo},thumbnail:{url:p.teams?.[0]?logo(p.teams[0]):leagueLogo},footer:{text:'Private player notification • UHL',icon_url:leagueLogo},timestamp:createdAt||new Date().toISOString()};
}

export function applyAutomationStyle(embeds:APIEmbed[],style:unknown):APIEmbed[]{
 const s=(style||{}) as {color?:string;author?:string;footer?:string};
 if(typeof s.color==='string'&&/^#[0-9a-f]{6}$/i.test(s.color))for(const e of embeds)e.color=parseInt(s.color.slice(1),16);
 if(s.author?.trim()&&embeds[0]?.author)embeds[0].author.name=s.author.slice(0,256);
 const last=embeds[embeds.length-1];
 // Preview labels and official reference IDs must survive styling.
 if(s.footer?.trim()&&last?.footer&&!last.footer.text.includes('PREVIEW ONLY'))last.footer.text=(last.footer.text+' • '+s.footer.slice(0,300)).slice(0,1024);
 return embeds;
}
export function addDmLink(embed:APIEmbed,presentation:unknown,siteOrigin:string|null):APIEmbed{
 const p=(presentation||{}) as {page?:string};
 if(!siteOrigin||!p.page||!['account.html','account.html#offers'].includes(p.page))return embed;
 try{
  const origin=new URL(siteOrigin);
  if(origin.protocol!=='https:'||origin.username||origin.password||origin.pathname!=='/')return embed;
  const url=new URL(p.page,origin).href;
  embed.description=(embed.description||'').slice(0,3700)+'\n\n[Open My account]('+url+')';
 }catch{/* no link if configuration is invalid */}
 return embed;
}
