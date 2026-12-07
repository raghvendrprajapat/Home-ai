/**
 * D95 AI Redesign choices shown in the app: ids with English and Hindi labels. The server keeps its own list with the
 * English prompt words (server/vercel/room-ai/design-catalogue.ts); a server test checks that both have exactly the same
 * ids and palette colours. Plain data only (no imports), so the server test can read it.
 */
export type DesignMode='interior'|'exterior'|'garden';
export type Strictness='strict'|'balanced'|'creative';
export type Label=readonly [en:string,hi:string];
export interface Choice {readonly id:string;readonly label:Label}
export interface Palette extends Choice {readonly colours:readonly string[]}

export const MODES:readonly {readonly id:DesignMode;readonly label:Label;readonly hint:Label}[]=[
 {id:'interior',label:['Inside a room','कमरे के अंदर'],hint:['Living room, bedroom, kitchen, shop…','बैठक, बेडरूम, रसोई, दुकान…']},
 {id:'exterior',label:['Outside of a building','इमारत का बाहरी हिस्सा'],hint:['House front, villa, shop front…','घर का सामना, विला, दुकान का सामना…']},
 {id:'garden',label:['Garden or terrace','बगीचा या छत'],hint:['Lawn, terrace, balcony, courtyard…','लॉन, छत, बालकनी, आँगन…']},
];

export const SPACES:Readonly<Record<DesignMode,readonly Choice[]>>={
 interior:[
  {id:'living',label:['Living room','बैठक']},{id:'bedroom',label:['Bedroom','बेडरूम']},{id:'kitchen',label:['Kitchen','रसोई']},
  {id:'bathroom',label:['Bathroom','बाथरूम']},{id:'dining',label:['Dining room','डाइनिंग रूम']},{id:'kids',label:["Kids' room",'बच्चों का कमरा']},
  {id:'study',label:['Home office','घर का दफ़्तर']},{id:'pooja',label:['Pooja room','पूजा घर']},{id:'office',label:['Office','दफ़्तर']},
  {id:'shop',label:['Shop','दुकान']},{id:'cafe',label:['Café','कैफ़े']},{id:'restaurant',label:['Restaurant','रेस्टोरेंट']},
 ],
 exterior:[
  {id:'house',label:['House','मकान']},{id:'villa',label:['Villa','विला']},{id:'apartment',label:['Apartment building','अपार्टमेंट बिल्डिंग']},
  {id:'rowhouse',label:['Row house','रो हाउस']},{id:'farmhouse',label:['Farmhouse','फ़ार्महाउस']},{id:'shopfront',label:['Shop front','दुकान का सामना']},
  {id:'office',label:['Office building','दफ़्तर की इमारत']},{id:'cafe',label:['Café or restaurant','कैफ़े या रेस्टोरेंट']},
 ],
 garden:[
  {id:'lawn',label:['Garden with lawn','लॉन वाला बगीचा']},{id:'terrace',label:['Rooftop terrace','छत']},{id:'balcony',label:['Balcony','बालकनी']},
  {id:'courtyard',label:['Courtyard','आँगन']},{id:'frontyard',label:['Front yard','घर के आगे की जगह']},
 ],
};

export const STYLES:readonly Choice[]=[
 {id:'modern',label:['Modern','मॉडर्न']},{id:'minimal',label:['Minimal','मिनिमल']},{id:'indian-modern',label:['Modern Indian','मॉडर्न भारतीय']},
 {id:'indian-classic',label:['Traditional Indian','पारंपरिक भारतीय']},{id:'scandinavian',label:['Scandinavian','स्कैंडिनेवियन']},
 {id:'industrial',label:['Industrial','इंडस्ट्रियल']},{id:'boho',label:['Boho','बोहो']},{id:'japandi',label:['Japandi','जापांडी']},
 {id:'midcentury',label:['Mid-century','मिड-सेंचुरी']},{id:'luxury',label:['Luxury','लग्ज़री']},{id:'rustic',label:['Rustic','देहाती (रस्टिक)']},
 {id:'coastal',label:['Coastal','समुद्री (कोस्टल)']},{id:'artdeco',label:['Art deco','आर्ट डेको']},{id:'tropical',label:['Tropical','ट्रॉपिकल']},
 {id:'classic',label:['Classic','क्लासिक']},{id:'eclectic',label:['Mixed (eclectic)','मिला-जुला']},
];

export const MOODS:readonly Choice[]=[
 {id:'calm',label:['Calm','शांत']},{id:'cosy',label:['Warm & cosy','गर्म और आरामदायक']},{id:'airy',label:['Bright & airy','उजला और खुला']},
 {id:'bold',label:['Bold','चटकीला']},{id:'elegant',label:['Elegant','शानदार']},{id:'natural',label:['Natural','प्राकृतिक']},
];

export const PALETTES:readonly Palette[]=[
 {id:'sand',label:['Sand','रेत'],colours:['#f4efe6','#e3d5c0','#c8b293','#8f7a5f','#4a4036']},
 {id:'terracotta',label:['Terracotta','टेराकोटा'],colours:['#f3e6da','#e2b493','#c4704b','#8e4a33','#4b2c22']},
 {id:'sage',label:['Sage green','सेज हरा'],colours:['#f2f1e8','#d6dcc6','#a9b78f','#6f805c','#3d4a35']},
 {id:'ocean',label:['Ocean blue','समुद्री नीला'],colours:['#f4f7f9','#cfe0ea','#8fb4cb','#3f7193','#1f3a52']},
 {id:'mono',label:['Black & white','काला-सफ़ेद'],colours:['#ffffff','#d9d9d9','#9a9a9a','#4d4d4d','#141414']},
 {id:'pastel',label:['Pastel','हल्के (पेस्टल)'],colours:['#fbf3f2','#f6d6d3','#d9e7f2','#e3f0dc','#efe3f4']},
 {id:'royal',label:['Royal blue & gold','शाही नीला और सुनहरा'],colours:['#f6f1e4','#d8b75e','#a8832f','#1f3c6e','#122444']},
 {id:'wood',label:['Warm wood','गर्म लकड़ी'],colours:['#fbf8f3','#e8d4b8','#c39a6b','#8a5f3c','#4f3522']},
];

export const STRICTNESS:readonly {readonly id:Strictness;readonly label:Label;readonly hint:Label}[]=[
 {id:'strict',label:['Keep the structure','ढाँचा वैसा ही रखें'],hint:['Same walls, windows and furniture places; new colours, materials and decor.','वही दीवारें, खिड़कियाँ और फ़र्नीचर की जगह; नए रंग, मटीरियल और सजावट।']},
 {id:'balanced',label:['Balanced','संतुलित'],hint:['Same walls and windows; furniture may change and move.','वही दीवारें और खिड़कियाँ; फ़र्नीचर बदल और खिसक सकता है।']},
 {id:'creative',label:['Creative','पूरी आज़ादी'],hint:['Only the view and the basic shape stay; everything else can change.','सिर्फ़ नज़रिया और मूल आकार रहता है; बाकी सब बदल सकता है।']},
];

export const MAX_NOTE=120;
export const pick=(label:Label,locale:'en'|'hi'):string=>locale==='hi'?label[1]:label[0];
