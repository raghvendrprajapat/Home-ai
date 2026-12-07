import type {Label} from './catalogue';

/**
 * D98 AI Redesign editing choices (MASTER §3.4) with English/Hindi labels. The server has the same ids with the English
 * words used in its fixed prompts (server/vercel/room-ai/design-edit.ts); design-edit.test.ts checks both lists match.
 */
export type EditAction='replace'|'add'|'remove'|'recolour'|'declutter'|'furnish'|'lighting'|'refine';
interface Item {readonly id:string;readonly label:Label}
export const EDIT_TOOLS:readonly (Item&{readonly id:EditAction;readonly hint:Label;readonly mask:'needed'|'optional'|'none'})[]=[
 {id:'replace',label:['Replace','बदलें'],hint:['Mark something and swap it for a new piece.','किसी चीज़ को चुनें और उसकी जगह नई चीज़ लगाएँ।'],mask:'needed'},
 {id:'add',label:['Add','जोड़ें'],hint:['Mark an empty spot and add a piece there.','ख़ाली जगह चुनें और वहाँ कोई चीज़ जोड़ें।'],mask:'needed'},
 {id:'remove',label:['Remove','हटाएँ'],hint:['Mark things to take away (0.2 % to 60 % of the picture).','हटाने वाली चीज़ें चुनें (तस्वीर का 0.2 % से 60 %)।'],mask:'needed'},
 {id:'recolour',label:['Recolour','रंग बदलें'],hint:['Mark walls or surfaces (tap them with AI, or brush) and give them a new colour or finish.','दीवार या सतह चुनें (AI से छूकर या ब्रश से) और नया रंग या फ़िनिश दें।'],mask:'needed'},
 {id:'declutter',label:['Declutter','सामान हटाएँ'],hint:['Clear the mess; fixed furniture stays.','बिखरा सामान हटाएँ; बड़ा फ़र्नीचर रहेगा।'],mask:'none'},
 {id:'furnish',label:['Furnish','फ़र्नीचर लगाएँ'],hint:['Fill an empty room; walls, windows and doors stay.','ख़ाली कमरे में फ़र्नीचर; दीवारें, खिड़कियाँ, दरवाज़े वही रहेंगे।'],mask:'none'},
 {id:'lighting',label:['Lighting','रोशनी'],hint:['Change only the light and time of day.','सिर्फ़ रोशनी और दिन का समय बदलें।'],mask:'none'},
 {id:'refine',label:['Refine','सुधारें'],hint:['Describe a small change in your own words.','अपने शब्दों में छोटा बदलाव लिखें।'],mask:'optional'},
];
export const ITEMS:readonly Item[]=[
 {id:'sofa',label:['Sofa','सोफ़ा']},{id:'armchair',label:['Armchair','आरामकुर्सी']},{id:'bed',label:['Bed','पलंग']},{id:'wardrobe',label:['Wardrobe','अलमारी']},
 {id:'dining-table',label:['Dining table','खाने की मेज़']},{id:'coffee-table',label:['Coffee table','कॉफ़ी टेबल']},{id:'chair',label:['Chair','कुर्सी']},{id:'desk',label:['Desk','डेस्क']},
 {id:'tv-unit',label:['TV unit','टीवी यूनिट']},{id:'bookshelf',label:['Bookshelf','किताबों की अलमारी']},{id:'rug',label:['Rug','दरी / कालीन']},{id:'curtains',label:['Curtains','पर्दे']},
 {id:'pendant-lamp',label:['Pendant lamp','लटकने वाला लैंप']},{id:'floor-lamp',label:['Floor lamp','फ़्लोर लैंप']},{id:'plant',label:['Plant','पौधा']},{id:'wall-art',label:['Wall art','दीवार की तस्वीर']},
];
export const MATERIALS:readonly Item[]=[
 {id:'leather',label:['Leather','चमड़ा']},{id:'fabric',label:['Fabric','कपड़ा']},{id:'velvet',label:['Velvet','मख़मल']},{id:'linen',label:['Linen','लिनन']},
 {id:'wood',label:['Wood','लकड़ी']},{id:'rattan',label:['Rattan','बेंत']},{id:'metal',label:['Metal','धातु']},{id:'glass',label:['Glass','काँच']},
];
export const FINISHES:readonly Item[]=[
 {id:'matte',label:['Matte paint','मैट पेंट']},{id:'textured',label:['Textured paint','टेक्सचर पेंट']},{id:'lime',label:['Lime plaster','चूने का प्लास्टर']},{id:'wallpaper',label:['Wallpaper','वॉलपेपर']},
];
export const DECLUTTER:readonly Item[]=[{id:'light',label:['Light tidy','थोड़ी सफ़ाई']},{id:'full',label:['Full clear-out','पूरी सफ़ाई']}];
export const DENSITY:readonly Item[]=[{id:'minimal',label:['Minimal','कम']},{id:'standard',label:['Standard','सामान्य']},{id:'full',label:['Full','भरपूर']}];
export const LIGHTING:readonly Item[]=[
 {id:'daylight',label:['Daylight','दिन की रोशनी']},{id:'golden',label:['Golden hour','सुनहरी शाम']},{id:'evening',label:['Warm evening','गर्म शाम']},{id:'night',label:['Cool night','ठंडी रात']},
];
export const MIN_TEXT=3,MAX_ITEM_TEXT=200,MAX_REFINE=300,MIN_COVER=.002,MAX_REMOVE_COVER=.6,MIN_BRUSH=5,MAX_BRUSH=200;
