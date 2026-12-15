/**
 * D101 HR05 shared test table for the masking rules in docs/plan/home-repair/02-requirements.md R5. Every expected output
 * is worked out by hand from the rule table, not produced by running the code. masking.test.ts runs both copies of the
 * masking code (app and server) over this table.
 */
export interface MaskCase {readonly input:string;readonly expected:string}

/** Text that holds personal details: each must come out exactly as `expected`. */
export const MUST_MASK:readonly MaskCase[]=[
 // Indian mobile numbers, many ways of writing them
 {input:'9876543210',expected:'[phone]'},
 {input:'98765 43210',expected:'[phone]'},
 {input:'98765-43210',expected:'[phone]'},
 {input:'+91 98765 43210',expected:'[phone]'},
 {input:'+91-98765-43210',expected:'[phone]'},
 {input:'+919876543210',expected:'[phone]'},
 {input:'919876543210',expected:'[phone]'},
 {input:'91 9876543210',expected:'[phone]'},
 {input:'09876543210',expected:'[phone]'},
 {input:'098765-43210',expected:'[phone]'},
 {input:'0 98765 43210',expected:'[phone]'},
 {input:'(+91) 98765 43210',expected:'[phone]'},
 {input:'98 7654 3210',expected:'[phone]'},
 {input:'9876 543 210',expected:'[phone]'},
 {input:'987 654 3210',expected:'[phone]'},
 {input:'6123456789',expected:'[phone]'},
 {input:'7000000000',expected:'[phone]'},
 {input:'8123456789',expected:'[phone]'},
 {input:'Call me on 9876543210 after 6 pm',expected:'Call me on [phone] after 6 pm'},
 {input:'My number is +91 98765 43210.',expected:'My number is [phone].'},
 {input:'phone:9876543210',expected:'phone:[phone]'},
 {input:'WhatsApp 98765-43210, thanks',expected:'WhatsApp [phone], thanks'},
 {input:'9876543210/9123456789',expected:'[phone]/[phone]'},
 {input:'9876543210,9123456789',expected:'[phone],[phone]'},
 {input:'Ring 9876543210 or 9123456780',expected:'Ring [phone] or [phone]'},
 {input:'tel:+919876543210',expected:'tel:[phone]'},
 {input:'मेरा नंबर 9876543210 है',expected:'मेरा नंबर [phone] है'},
 {input:'कॉल करें +91 98765 43210 पर',expected:'कॉल करें [phone] पर'},
 {input:'मोबाइल ९८७६५४३२१०',expected:'मोबाइल [phone]'},
 {input:'+९१ ९८७६५ ४३२१०',expected:'[phone]'},
 // landlines: 0 + 2-4 digit STD code + 6-8 digits
 {input:'011-2345 6789',expected:'[phone]'},
 {input:'011 23456789',expected:'[phone]'},
 {input:'01123456789',expected:'[phone]'},
 {input:'0120-4567890',expected:'[phone]'},
 {input:'(011) 2345 6789',expected:'[phone]'},
 {input:'022-24567890',expected:'[phone]'},
 {input:'0522 2345678',expected:'[phone]'},
 {input:'040-23456789',expected:'[phone]'},
 {input:'0141-2345678',expected:'[phone]'},
 {input:'07342 123456',expected:'[phone]'},
 {input:'Office: 011-2345 6789 (till 5)',expected:'Office: [phone] (till 5)'},
 {input:'Landline 0120-4567890 ok',expected:'Landline [phone] ok'},
 // e-mail
 {input:'ram@gmail.com',expected:'[email]'},
 {input:'Mail me: ram.kumar@example.co.in please',expected:'Mail me: [email] please'},
 {input:'a_b-c+d@sub.domain.org',expected:'[email]'},
 {input:'RAM123@Yahoo.com',expected:'[email]'},
 {input:'ईमेल ram@gmail.com भेजें',expected:'ईमेल [email] भेजें'},
 {input:'x@y.in, z@w.in',expected:'[email], [email]'},
 {input:'ram@gmail.com 9876543210',expected:'[email] [phone]'},
 {input:'9876543210@upi',expected:'[phone]@upi'},
 // 12-digit ID-like numbers
 {input:'1234 5678 9012',expected:'[id number]'},
 {input:'123456789012',expected:'[id number]'},
 {input:'1234-5678-9012',expected:'[id number]'},
 {input:'Aadhaar 2345 6789 0123 ok',expected:'Aadhaar [id number] ok'},
 {input:'ID: 234567890123.',expected:'ID: [id number].'},
 {input:'आधार 1234 5678 9012 है',expected:'आधार [id number] है'},
 {input:'112233445566',expected:'[id number]'},
 {input:'9999 8888 7777',expected:'[id number]'},
 {input:'आधार १२३४ ५६७८ ९०१२',expected:'आधार [id number]'},
 // several kinds in one text
 {input:'Raju 9876543210, raju@mail.com, Aadhaar 1234 5678 9012',expected:'Raju [phone], [email], Aadhaar [id number]'},
 {input:'tap leaks; call 011-2345 6789 or 98765 43210',expected:'tap leaks; call [phone] or [phone]'},
 {input:'Leak under sink.\nCall 9876543210\nor mail a@b.com',expected:'Leak under sink.\nCall [phone]\nor mail [email]'},
];

/** Ordinary repair text: none of it may change. */
export const MUST_NOT_MASK:readonly string[]=[
 '2 BHK flat','1200 sq ft','3 years old','PIN 110001','pin code 400001','₹15000','₹1,50,000','Rs 2,50,000','₹ 9,99,999',
 '12/03/2024','12-03-2024','2024-03-12','15 March 2024','10:30 am','9 x 12 ft','1/2 inch pipe','3/4 inch pipe','1 1/2 inch','2 inch PVC',
 '4 mm wire','1.5 sq mm wire','2.5 sq mm','6 amp socket','230 V','50 Hz','100 mm','Room 12','Flat 402, 4th floor','since 3 days','2 weeks',
 '20 litres','Tank 500 L','pipe 32 mm','I paid 4500 last month','1st floor','wall 12 ft high','age 15 years','built in 1998','year 2005',
 'block A-12','plot no 45','sector 62','bill 3456','bill no. 123456','invoice 20240315','987654321','12345678901','1234567890123',
 '1234 5678','12 34 56 78 90','5 5 5 5 5 5 5 5 5 5','7 5 3 1 0 0 0 0 0 0','pipe sizes 6 12 20 25 32 40','9876','98765','01234',
 '01-03-2024 10:30','Water leaks from the ceiling since 3 days. It smells damp.','पानी की पाइप से रिसाव है, 2 दिन से',
 '२ BHK','१२०० sq ft','पिन 110001','कीमत ₹१५०००','email me','the @ sign','a @ b','user@localhost','name@',
];
