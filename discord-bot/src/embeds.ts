import type { APIEmbed } from 'discord.js';
const base='https://raw.githubusercontent.com/coastlinesocials/UnitedHockeyLeague/main/site/';
const leagueLogo=base+'logo.jpg';
const teamSlugs=new Set(["anaheim-ducks","boston-bruins","buffalo-sabres","calgary-flames","carolina-hurricanes","chicago-blackhawks","colorado-avalanche","columbus-blue-jackets","dallas-stars","detroit-red-wings","edmonton-oilers","florida-panthers","los-angeles-kings","minnesota-wild","montreal-canadiens","nashville-predators","new-jersey-devils","new-york-islanders","new-york-rangers","ottawa-senators","philadelphia-flyers","pittsburgh-penguins","san-jose-sharks","seattle-kraken","st-louis-blues","tampa-bay-lightning","toronto-maple-leafs","utah-mammoth","vancouver-canucks","vegas-golden-knights","washington-capitals","winnipeg-jets"]);
function logo(name:string){const slug=name.toLowerCase().replaceAll('.','').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');return teamSlugs.has(slug)?base+'logos/'+slug+'.png':leagueLogo;}
const colors:Record<string,number>={trade:0x3696d8,draft:0xe3b341,bid:0x2ba77b,waiver:0xe08a39,management:0x8467ce,roster:0x3696d8};
// Discord permits one thumbnail per embed. Two equally prominent team cards
// in a single message avoid shrinking either team logo into an author icon.
export function transactionEmbeds(title:string,body:string,presentation:unknown,createdAt?:string):APIEmbed[]{
 const p=(presentation||{}) as {type?:string;teams?:string[];received?:string[];preview?:boolean;reference?:number};
 const teams=Array.isArray(p.teams)?p.teams.filter(t=>typeof t==='string'):[];
 const color=colors[p.type||'']??0x3696d8;
 const footer={text:p.preview?'PREVIEW ONLY • No actual transaction':'Official League Transaction'+(p.reference?' • Trade #'+p.reference:''),icon_url:leagueLogo};
 const timestamp=createdAt||new Date().toISOString();
 if(p.type==='trade'&&teams.length>=2&&Array.isArray(p.received)){
   return teams.slice(0,2).map((name,i):APIEmbed=>({
     color,
     ...(i===0?{author:{name:'UNITED HOCKEY LEAGUE • SEASON 9',icon_url:leagueLogo},title:(p.preview?'[TEST] ':'')+'TRADE ANNOUNCEMENT',description:body.slice(0,1000)}:{}),
     thumbnail:{url:logo(name)},
     fields:[{name:name+' receives',value:(p.received![i]||'No assets').split('\n').map(s=>'• '+s).join('\n').slice(0,1024),inline:false}],
     ...(i===1?{footer,timestamp}:{})
   }));
 }
 return [{title:(p.preview?'[TEST] ':'')+title.toUpperCase().slice(0,220),description:body.slice(0,1800),color,author:{name:'UNITED HOCKEY LEAGUE • SEASON 9',icon_url:leagueLogo},thumbnail:{url:teams[0]?logo(teams[0]):leagueLogo},footer,timestamp}];
}
