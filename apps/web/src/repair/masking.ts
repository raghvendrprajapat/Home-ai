/**
 * D101 HR05 (R5): personal details are hidden in the description before it is stored or sent, and again on the server.
 * This file and `server/vercel/repair/masking.ts` are the same code (masking.test.ts compares them byte for byte and
 * runs both on one shared table). Rules: Indian mobile numbers and landlines become [phone], e-mail addresses become
 * [email], and 12-digit ID-like numbers become [id number]. Devanagari digits are treated as ordinary digits when
 * looking for numbers, and the rest of the text is left exactly as written. It never throws: if anything goes wrong
 * the whole text is dropped (fail closed) and `failed` is true.
 */
export interface MaskHits {readonly phone:number;readonly email:number;readonly id:number;readonly failed:boolean}
export interface Masked {readonly text:string;readonly hits:MaskHits}

const GAP='[ \\u00a0-]'; // one space, no-break space or hyphen between groups of digits
const EMAIL=/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g;
// optional +91 / 91 / 0, then 10 digits starting 6-9 with at most one space or hyphen between digits
const MOBILE=new RegExp(`(?<!\\d)(?:\\(?\\+?91\\)?${GAP}?|0${GAP}?)?[6-9](?:${GAP}?\\d){9}(?!\\d)`,'g');
// 0, a 2-4 digit STD code, then 6-8 digits (optionally in brackets / grouped)
const LANDLINE=new RegExp(`(?<!\\d)\\(?0\\d{2,4}\\)?${GAP}?(?:\\d${GAP}?){5,7}\\d(?!\\d)`,'g');
// dddd dddd dddd, dddd-dddd-dddd or 12 digits in a row
const ID_LIKE=new RegExp(`(?<!\\d)\\d{4}${GAP}?\\d{4}${GAP}?\\d{4}(?!\\d)`,'g');
const SEPARATOR=/[ \u00a0-]+/;

/** Devanagari digits ०-९ (U+0966-U+096F) as ASCII digits, character for character, so positions stay the same. */
const asciiDigits=(text:string)=>text.replace(/[०-९]/g,c=>String.fromCharCode(c.charCodeAt(0)-0x0966+48));
/** A mobile number is written in groups of at least 2 digits (a lone first "0" is fine); "7 5 3 1 0 0 0 0 0 0" is not a number. */
const groupedLikeANumber=(match:string)=>match.replace(/[()+]/g,'').split(SEPARATOR).filter(Boolean).every((g,i)=>g.length>=2||(i===0&&g==='0'));

type Pass={readonly regex:RegExp;readonly token:string;readonly key:'phone'|'email'|'id';readonly accept?:(match:string)=>boolean};
const PASSES:readonly Pass[]=[
 {regex:EMAIL,token:'[email]',key:'email'},
 {regex:MOBILE,token:'[phone]',key:'phone',accept:groupedLikeANumber},
 {regex:LANDLINE,token:'[phone]',key:'phone'},
 {regex:ID_LIKE,token:'[id number]',key:'id'},
];

export function maskPersonal(text:string):Masked{
 const failed:Masked={text:'',hits:{phone:0,email:0,id:0,failed:true}};
 try{
  if(typeof text!=='string')return failed;
  const count={phone:0,email:0,id:0};
  let shown=text,seen=asciiDigits(text); // `shown` is what the person wrote, `seen` is the same text with ASCII digits for matching
  for(const pass of PASSES){
   let out='',outSeen='',from=0;
   for(const match of seen.matchAll(pass.regex)){
    const start=match.index!,end=start+match[0].length;
    if(pass.accept&&!pass.accept(match[0]))continue;
    out+=shown.slice(from,start)+pass.token;outSeen+=seen.slice(from,start)+pass.token;from=end;count[pass.key]++;
   }
   shown=out+shown.slice(from);seen=outSeen+seen.slice(from);
  }
  return {text:shown,hits:{...count,failed:false}};
 }catch{
  return failed;
 }
}
