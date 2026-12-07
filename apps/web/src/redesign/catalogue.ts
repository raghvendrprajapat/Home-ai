/**
 * D95/D96 AI Redesign choices shown in the app: ids with English and Hindi labels. The server keeps its own list with the
 * English prompt words (server/vercel/room-ai/design-catalogue.ts); a server test checks that both have exactly the same
 * ids and palette colours. Plain data only (no imports), so the server test can read it.
 * D96 values follow the owner's MASTER prompt §3.3/§4 (see docs/decisions/ai-redesign.md for the two added room types).
 */
export type DesignMode='interior'|'exterior'|'garden';
export type Strictness='strict'|'balanced'|'creative';
export type Label=readonly [en:string,hi:string];
export interface Choice {readonly id:string;readonly label:Label}
export interface Style extends Choice {readonly description:Label}
export interface Palette extends Choice {readonly colours:readonly string[]}

export const MODES:readonly {readonly id:DesignMode;readonly label:Label;readonly hint:Label}[]=[
 {id:'interior',label:['Inside a room','कमरे के अंदर'],hint:['Living room, bedroom, kitchen, shop…','बैठक, बेडरूम, रसोई, दुकान…']},
 {id:'exterior',label:['Outside of a building','इमारत का बाहरी हिस्सा'],hint:['House, villa, shop, hotel…','मकान, विला, दुकान, होटल…']},
 {id:'garden',label:['Garden or outdoor space','बगीचा या खुली जगह'],hint:['Lawn, patio, balcony, rooftop…','लॉन, आँगन, बालकनी, छत…']},
];

/** Interior room types and exterior building types; for garden these are the optional sub-types (no type is needed). */
export const SPACES:Readonly<Record<DesignMode,readonly Choice[]>>={
 interior:[
  {id:'living',label:['Living room','बैठक']},{id:'kitchen',label:['Kitchen','रसोई']},{id:'bedroom',label:['Bedroom','बेडरूम']},
  {id:'bathroom',label:['Bathroom','बाथरूम']},{id:'dining',label:['Dining room','डाइनिंग रूम']},{id:'study',label:['Home office','घर का दफ़्तर']},
  {id:'kids',label:["Kids' room",'बच्चों का कमरा']},{id:'game',label:['Game room','गेम रूम']},{id:'office',label:['Office','दफ़्तर']},
  {id:'cafe',label:['Café','कैफ़े']},{id:'restaurant',label:['Restaurant','रेस्टोरेंट']},{id:'balcony',label:['Balcony / terrace','बालकनी / छत']},
  {id:'attic',label:['Attic','अटारी']},{id:'other',label:['Other','अन्य']},{id:'pooja',label:['Pooja room','पूजा घर']},{id:'shop',label:['Shop','दुकान']},
 ],
 exterior:[
  {id:'villa',label:['Villa','विला']},{id:'house',label:['House','मकान']},{id:'apartment',label:['Apartment','अपार्टमेंट']},
  {id:'townhouse',label:['Townhouse','टाउनहाउस']},{id:'cottage',label:['Cottage','कॉटेज']},{id:'cabin',label:['Cabin','केबिन']},
  {id:'tiny',label:['Tiny house','छोटा घर']},{id:'dome',label:['Dome house','गुंबद वाला घर']},{id:'tower',label:['Tower','टावर']},
  {id:'hotel',label:['Hotel','होटल']},{id:'resort',label:['Resort','रिज़ॉर्ट']},{id:'office',label:['Office','दफ़्तर की इमारत']},
  {id:'shop',label:['Shop','दुकान']},{id:'cafe',label:['Café','कैफ़े']},{id:'stall',label:['Stall or booth','स्टॉल या बूथ']},
  {id:'farm',label:['Farm','फ़ार्म']},{id:'courtyard',label:['Courtyard','आँगन']},{id:'pool',label:['Swimming pool','स्विमिंग पूल']},
  {id:'other',label:['Other','अन्य']},
 ],
 garden:[
  {id:'frontyard',label:['Front yard','घर के आगे का हिस्सा']},{id:'backyard',label:['Backyard','घर के पीछे का हिस्सा']},{id:'patio',label:['Patio','पैटियो']},
  {id:'balcony',label:['Balcony garden','बालकनी बगीचा']},{id:'rooftop',label:['Rooftop','छत का बगीचा']},{id:'courtyard',label:['Courtyard','आँगन']},
 ],
};

export const GARDEN_ELEMENTS:readonly Choice[]=[
 {id:'lawn',label:['Lawn','लॉन']},{id:'flowerbeds',label:['Flower beds','फूलों की क्यारियाँ']},{id:'trees',label:['Trees','पेड़']},
 {id:'path',label:['Path','रास्ता']},{id:'deck',label:['Deck','लकड़ी का डेक']},{id:'pergola',label:['Pergola','पर्गोला']},
 {id:'water',label:['Water feature','फव्वारा / पानी']},{id:'seating',label:['Seating','बैठने की जगह']},{id:'lighting',label:['Lighting','लाइटिंग']},
];
export const MAX_ELEMENTS=6;
export const MAINTENANCE:readonly Choice[]=[
 {id:'low',label:['Low care','कम देखभाल']},{id:'medium',label:['Medium care','मध्यम देखभाल']},{id:'high',label:['High care','ज़्यादा देखभाल']},
];

/** The 22 style presets with our own one-line descriptions. */
export const STYLES:readonly Style[]=[
 {id:'modern',label:['Modern','मॉडर्न'],description:['Clean lines, simple shapes, calm base with one accent.','साफ़ लाइनें, सादे आकार, शांत रंग और एक उभरता रंग।']},
 {id:'contemporary',label:['Contemporary','कंटेम्पररी'],description:['Today\'s look: soft curves and mixed textures.','आज का लुक: नरम घुमाव और अलग-अलग बनावट।']},
 {id:'minimalist',label:['Minimalist','मिनिमलिस्ट'],description:['Very few things, open space, quiet colours.','बहुत कम सामान, खुली जगह, शांत रंग।']},
 {id:'scandinavian',label:['Scandinavian','स्कैंडिनेवियन'],description:['Light wood, white walls, cosy fabrics.','हल्की लकड़ी, सफ़ेद दीवारें, आरामदायक कपड़े।']},
 {id:'japandi',label:['Japandi','जापांडी'],description:['Japanese calm with Nordic warmth; low, natural pieces.','जापानी शांति और नॉर्डिक गर्माहट; नीचा, प्राकृतिक फ़र्नीचर।']},
 {id:'industrial',label:['Industrial','इंडस्ट्रियल'],description:['Brick, metal, concrete and factory-style lights.','ईंट, धातु, कंक्रीट और फ़ैक्ट्री जैसी लाइटें।']},
 {id:'midcentury',label:['Mid-century modern','मिड-सेंचुरी मॉडर्न'],description:['1950s–60s shapes, slim legs, teak and mustard.','1950–60 के आकार, पतले पाये, सागौन और सरसों रंग।']},
 {id:'bohemian',label:['Bohemian','बोहेमियन'],description:['Layered rugs, plants, patterns and handmade pieces.','परतदार दरियाँ, पौधे, पैटर्न और हाथ का बना सामान।']},
 {id:'farmhouse',label:['Farmhouse','फ़ार्महाउस'],description:['Warm wood, white paint, simple country comfort.','गर्म लकड़ी, सफ़ेद रंग, सादा देसी आराम।']},
 {id:'rustic',label:['Rustic','रस्टिक'],description:['Rough wood, stone and natural, aged materials.','खुरदरी लकड़ी, पत्थर और पुराने प्राकृतिक मटीरियल।']},
 {id:'traditional',label:['Traditional','पारंपरिक'],description:['Classic furniture, rich wood, symmetry and detail.','क्लासिक फ़र्नीचर, गहरी लकड़ी, संतुलन और बारीकी।']},
 {id:'transitional',label:['Transitional','ट्रांज़िशनल'],description:['Between classic and modern; soft and timeless.','क्लासिक और मॉडर्न के बीच; नरम और सदाबहार।']},
 {id:'eclectic',label:['Eclectic','एक्लेक्टिक'],description:['A bold mix of styles, colours and eras.','अलग-अलग स्टाइल, रंगों और दौर का मेल।']},
 {id:'coastal',label:['Coastal','कोस्टल'],description:['Breezy whites and blues, light wood, natural fibres.','हवादार सफ़ेद और नीला, हल्की लकड़ी, प्राकृतिक रेशे।']},
 {id:'mediterranean',label:['Mediterranean','मेडिटेरेनियन'],description:['Arches, terracotta, plaster walls, sunny colours.','मेहराब, टेराकोटा, प्लास्टर दीवारें, धूप जैसे रंग।']},
 {id:'artdeco',label:['Art Deco','आर्ट डेको'],description:['Bold geometry, brass, velvet and glamour.','तीखी ज्यामिति, पीतल, मखमल और चमक।']},
 {id:'luxury',label:['Luxury glam','लग्ज़री ग्लैम'],description:['Marble, gold accents, plush fabrics and sparkle.','संगमरमर, सुनहरे टच, मुलायम कपड़े और चमक।']},
 {id:'tropical',label:['Tropical','ट्रॉपिकल'],description:['Lush plants, rattan, bright and airy.','घने पौधे, बेंत, उजला और हवादार।']},
 {id:'indian',label:['Indian contemporary','भारतीय कंटेम्पररी'],description:['Jaali, brass, warm wood and rich Indian textiles.','जाली, पीतल, गर्म लकड़ी और भारतीय कपड़े।']},
 {id:'vintage',label:['Vintage','विंटेज'],description:['Old-world pieces, faded colours, collected charm.','पुराने ज़माने का सामान, फीके रंग, जमा की हुई खूबसूरती।']},
 {id:'kids',label:['Kids playful','बच्चों वाला मज़ेदार'],description:['Bright colours, fun shapes, safe and playful.','चटक रंग, मज़ेदार आकार, सुरक्षित और खेल भरा।']},
 {id:'zen',label:['Zen','ज़ेन'],description:['Quiet and balanced: stone, wood and soft light.','शांत और संतुलित: पत्थर, लकड़ी और हल्की रोशनी।']},
];
export const CUSTOM_STYLE='custom';
export const MIN_CUSTOM=3,MAX_CUSTOM=300;

export const MOODS:readonly Choice[]=[
 {id:'calm',label:['Calm','शांत']},{id:'airy',label:['Bright & airy','उजला और खुला']},{id:'cozy',label:['Cozy','आरामदायक']},
 {id:'elegant',label:['Elegant','शानदार']},{id:'playful',label:['Playful','मज़ेदार']},{id:'natural',label:['Natural','प्राकृतिक']},
 {id:'zen',label:['Zen minimal','ज़ेन सादगी']},{id:'vibrant',label:['Vibrant','जीवंत']},{id:'romantic',label:['Romantic','रोमांटिक']},
 {id:'earthy',label:['Earthy','मिट्टी जैसा']},
];

export const PALETTES:readonly Palette[]=[
 {id:'warm-neutrals',label:['Warm Neutrals','गर्म हल्के रंग'],colours:['#f5efe6','#e6d8c3','#cdb79a','#a08566','#5e4b3c']},
 {id:'cool-greys',label:['Cool Greys','ठंडे ग्रे'],colours:['#f3f4f6','#d5d9de','#a9b0b8','#6b737c','#33383e']},
 {id:'terracotta',label:['Earthy Terracotta','मिट्टी टेराकोटा'],colours:['#f3e6da','#e2b493','#c4704b','#8e4a33','#4b2c22']},
 {id:'sage-cream',label:['Sage & Cream','सेज और क्रीम'],colours:['#f4f1e6','#dfe3cf','#a9b78f','#6f805c','#3d4a35']},
 {id:'navy-brass',label:['Navy & Brass','नेवी और पीतल'],colours:['#f5f1e8','#c9a45c','#9c7a35','#23395b','#141f33']},
 {id:'black-white',label:['Black & White','काला-सफ़ेद'],colours:['#ffffff','#e6e6e6','#9a9a9a','#3d3d3d','#111111']},
 {id:'pastels',label:['Soft Pastels','हल्के पेस्टल'],colours:['#fbf3f2','#f6d6d3','#d9e7f2','#e3f0dc','#efe3f4']},
 {id:'jewel',label:['Jewel Tones','रत्न जैसे रंग'],colours:['#0f5257','#1d3f8a','#6b2d6b','#9b1d3a','#c08a1e']},
 {id:'sandstone',label:['Sandstone Beige','बलुआ पत्थर बेज'],colours:['#f6efe3','#e9d9bd','#d4bb94','#b0946a','#7a6447']},
 {id:'forest-oak',label:['Forest Green & Oak','गहरा हरा और ओक'],colours:['#f3efe6','#c9a97c','#9a7650','#2f5d46','#1d3b2c']},
 {id:'monsoon',label:['Monsoon Blue','मानसून नीला'],colours:['#eef3f6','#c2d4df','#7fa3b8','#3e6a84','#1f3a4c']},
 {id:'marigold',label:['Festive Marigold','त्योहारी गेंदा'],colours:['#fff6e0','#ffd36b','#f5a623','#d9541e','#8a1c2b']},
];

export const STRICTNESS:readonly {readonly id:Strictness;readonly label:Label;readonly hint:Label}[]=[
 {id:'strict',label:['Strict','सख़्त (ढाँचा वही)'],hint:['Same view, walls, windows, doors and ceiling line; new colours, materials, furniture style and decor.','वही नज़रिया, दीवारें, खिड़कियाँ, दरवाज़े और छत की लाइन; नए रंग, मटीरियल, फ़र्नीचर स्टाइल और सजावट।']},
 {id:'balanced',label:['Balanced','संतुलित'],hint:['Same view, walls, windows and doors; furniture can also move.','वही नज़रिया, दीवारें, खिड़कियाँ और दरवाज़े; फ़र्नीचर खिसक भी सकता है।']},
 {id:'creative',label:['Creative','पूरी आज़ादी'],hint:['Only the camera view stays; everything else can change.','सिर्फ़ कैमरे का नज़रिया रहता है; बाकी सब बदल सकता है।']},
];

/** Photo rules for AI Redesign (MASTER §3.2). The working copy is re-drawn through a canvas, which drops EXIF/GPS data. */
export const PHOTO_TYPES:readonly string[]=['image/jpeg','image/png','image/webp','image/heic','image/heif'];
export const MAX_PHOTO_MB=25,MIN_SHORT_EDGE=512;

export const pick=(label:Label,locale:'en'|'hi'):string=>locale==='hi'?label[1]:label[0];
