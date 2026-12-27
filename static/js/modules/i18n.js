/**
 * Complete Offline Multi-Language Engine (English / Tamil / Hindi).
 *
 * - Translates static HTML text, placeholders, tooltips, dynamic headers,
 *   filters, buttons, modals, pagination, toasts, and safe status/action pills.
 * - Preserves original English text on every node so switching EN <-> TA <-> HI
 *   is 100% lossless with zero reload.
 * - NEVER modifies user-entered DB data (customer names, phones, product names,
 *   custom type names, descriptions, notes, shop name/address/tagline, inputs).
 */
(function () {
  // Exact phrase dictionary: "English" -> [Tamil, Hindi]
  const PHRASES = {
    // --- Navigation & Shell ---
    'Income & Billing': ['வருமானம் & பில்லிங்', 'आय और बिलिंग'],
    'Spending Details': ['செலவு விவரங்கள்', 'खर्च विवरण'],
    'Income Analysis': ['வருமான பகுப்பாய்வு', 'आय विश्लेषण'],
    'Products Catalog': ['பொருட்கள் பட்டியல்', 'उत्पाद सूची'],
    'Products & Types': ['பொருட்கள் & வகைகள்', 'उत्पाद और प्रकार'],
    'Master Types': ['வகைகள் மேலாண்மை', 'मास्टर प्रकार'],
    'Recycle Bin': ['மறுசுழற்சி தொட்டி', 'रीसायकल बिन'],
    'Customers': ['வாடிக்கையாளர்கள்', 'ग्राहक'],
    'Add Customer': ['வாடிக்கையாளர் சேர்', 'ग्राहक जोड़ें'],
    'Edit Customer': ['வாடிக்கையாளரைத் திருத்து', 'ग्राहक संपादित करें'],
    'Save Customer': ['வாடிக்கையாளரைச் சேமி', 'ग्राहक सहेजें'],
    'Total Customers': ['மொத்த வாடிக்கையாளர்கள்', 'कुल ग्राहक'],
    'Repeat Visitors': ['மீண்டும் வருபவர்கள்', 'दोहराने वाले ग्राहक'],
    'Unpaid Dues': ['நிலுவை தொகை', 'बकाया राशि'],
    'Last Visit': ['கடைசி வருகை', 'आखिरी आगमन'],
    'Visits': ['வருகைகள்', 'आगमन'],
    'History': ['வரலாறு', 'इतिहास'],
    'Direct Income': ['நேரடி வருமானம்', 'सीधी आय'],
    'Generated Bills': ['உருவாக்கிய பில்கள்', 'बने हुए बिल'],
    'Mark Paid': ['செலுத்தியது எனக் குறி', 'भुगतान पूर्ण करें'],
    'View Bill': ['பில்லைக் காண்க', 'बिल देखें'],
    'Export': ['ஏற்றுமதி', 'निर्यात'],
    'Directory of shop customers, visit frequency, total spending, and purchase history.': ['கடை வாடிக்கையாளர் பட்டியல், வருகை எண்ணிக்கை, மொத்த செலவு மற்றும் கொள்முதல் வரலாறு.', 'दुकान के ग्राहकों की सूची, आगमन संख्या, कुल खर्च और खरीद इतिहास।'],
    'Settings': ['அமைப்புகள்', 'सेटिंग्स'],
    'Shop, Bill & Mail Config': ['கடை, பில் & மின்னஞ்சல் அமைப்பு', 'दुकान, बिल व ईमेल सेटिंग'],
    'Counter 1 Active': ['கவுண்டர் 1 செயல்பாட்டில்', 'काउंटर 1 सक्रिय'],
    'Record transactions, manage customer payments, and generate bills.': ['பரிவர்த்தனைகளைப் பதிவு செய்யவும், வாடிக்கையாளர் பணம் மற்றும் பில்களை நிர்வகிக்கவும்.', 'लेनदेन दर्ज करें, ग्राहक भुगतान संभालें और बिल बनाएं।'],
    'Track shop expenses and monitor operating costs.': ['கடை செலவுகளைக் கண்காணித்து இயக்கச் செலவுகளை நிர்வகிக்கவும்.', 'दुकान के खर्च ट्रैक करें और लागत की निगरानी करें।'],
    'Comprehensive revenue, expense velocity, and spool telemetry.': ['விரிவான வருமானம், செலவு வேகம் மற்றும் பிரிண்ட் பதிவு பகுப்பாய்வு.', 'विस्तृत राजस्व, खर्च गति और प्रिंट गतिविधि विश्लेषण।'],
    'Manage products, auto IDs, active status, and income or expense types in one place.': ['பொருட்கள், தானியங்கி ID, செயல்பாட்டு நிலை மற்றும் வருமான/செலவு வகைகளை ஒரே இடத்தில் நிர்வகிக்கவும்.', 'उत्पाद, ऑटो ID, सक्रिय स्थिति और आय/खर्च प्रकार एक जगह प्रबंधित करें।'],
    'Configure text controls, interface theme (Light / Dark), accent color, contrast, and language.': ['எழுத்து கட்டுப்பாடுகள், தோற்றம் (லைட் / டார்க்), நிறம், மாறுபாடு மற்றும் மொழியை அமைக்கவும்.', 'टेक्स्ट नियंत्रण, थीम (लाइट / डार्क), रंग, कंट्रास्ट और भाषा सेट करें।'],
    'Configure shop details, receipt branding, terminal details, and email credentials (.env).': ['கடை விவரம், ரசீது பிராண்டிங், டெர்மினல் மற்றும் மின்னஞ்சல் (.env) அமைப்புகளை மாற்றவும்.', 'दुकान विवरण, रसीद ब्रांडिंग, टर्मिनल और ईमेल (.env) सेटिंग बदलें।'],
    'Safely review and manage deleted income and spending records. All original data is preserved.': ['நீக்கப்பட்ட வருமானம் மற்றும் செலவு பதிவுகளைப் பாதுகாப்பாக மீட்டெடுக்கவும் அல்லது நீக்கவும்.', 'हटाए गए आय और खर्च रिकॉर्ड सुरक्षित रूप से देखें, वापस लाएं या हटाएं।'],
    'Deleted records are automatically removed forever after 30 days.': ['நீக்கப்பட்ட பதிவுகள் 30 நாட்களுக்குப் பின் தானாகவே நிரந்தரமாக நீக்கப்படும்.', 'हटाए गए रिकॉर्ड 30 दिनों के बाद अपने आप स्थायी रूप से हट जाएंगे।'],
    'Deleted ID': ['நீக்கம் ID', 'डिलीट ID'],

    // --- Common Actions & Buttons ---
    'Add Income': ['வருமானம் சேர்', 'आय जोड़ें'],
    'Generate Bill': ['பில் உருவாக்கு', 'बिल बनाएं'],
    'Add Spending': ['செலவு சேர்', 'खर्च जोड़ें'],
    'Export Analytics': ['பகுப்பாய்வு ஏற்றுமதி', 'विश्लेषण निर्यात'],
    'Export CSV': ['CSV ஏற்றுமதி', 'CSV निर्यात'],
    'Refresh Bin': ['தொட்டியைப் புதுப்பி', 'बिन रीफ़्रेश करें'],
    'Apply Filter': ['வடிகட்டு', 'फ़िल्टर लागू करें'],
    'Reset': ['மீட்டமை', 'रीसेट'],
    'Clear': ['அழி', 'साफ़ करें'],
    'Done': ['முடிந்தது', 'हो गया'],
    'Close': ['மூடு', 'बंद करें'],
    'Cancel': ['ரத்து செய்', 'रद्द करें'],
    'Cancel Edit': ['திருத்தத்தை ரத்து செய்', 'संपादन रद्द करें'],
    'Save': ['சேமி', 'सहेजें'],
    'Save Changes': ['மாற்றங்களைச் சேமி', 'बदलाव सहेजें'],
    'Save Income': ['வருமானத்தைச் சேமி', 'आय सहेजें'],
    'Save Expense': ['செலவைச் சேமி', 'खर्च सहेजें'],
    'Save Settings': ['அமைப்புகளைச் சேமி', 'सेटिंग्स सहेजें'],
    'Save Shop Settings': ['கடை அமைப்புகளைச் சேமி', 'दुकान सेटिंग्स सहेजें'],
    'Save Mail Credentials to .env': ['மின்னஞ்சலை .env-ல் சேமி', 'ईमेल विवरण .env में सहेजें'],
    'Add': ['சேர்', 'जोड़ें'],
    'Add to Bill': ['பில்லில் சேர்', 'बिल में जोड़ें'],
    'Update Item': ['உருப்படியைப் புதுப்பி', 'आइटम अपडेट करें'],
    'Edit': ['திருத்து', 'संपादित करें'],
    'Delete': ['நீக்கு', 'हटाएं'],
    'Remove': ['அகற்று', 'हटाएं'],
    'View': ['காண்க', 'देखें'],
    'Print': ['அச்சிடு', 'प्रिंट करें'],
    'Image': ['படம்', 'छवि'],
    'Download PDF': ['PDF பதிவிறக்கு', 'PDF डाउनलोड'],
    'Send PDF Mail': ['PDF மின்னஞ்சல் அனுப்பு', 'PDF ईमेल भेजें'],
    'Restore': ['மீட்டெடு', 'पुनर्स्थापित करें'],
    'Restore Record': ['பதிவை மீட்டெடு', 'रिकॉर्ड पुनर्स्थापित करें'],
    'Restore All': ['அனைத்தையும் மீட்டெடு', 'सभी पुनर्स्थापित करें'],
    'Permanent Delete': ['நிரந்தரமாக நீக்கு', 'स्थायी रूप से हटाएं'],
    'Delete Forever': ['நிரந்தரமாக நீக்கு', 'हमेशा के लिए हटाएं'],
    'Delete Product': ['பொருளை நீக்கு', 'उत्पाद हटाएं'],
    'Delete Type': ['வகையை நீக்கு', 'प्रकार हटाएं'],
    'Move to Bin': ['தொட்டிக்கு நகர்த்து', 'बिन में भेजें'],
    'Empty Bin': ['தொட்டியைக் காலி செய்', 'बिन खाली करें'],
    'Empty': ['காலி செய்', 'खाली करें'],
    'Cancel & Re-bill': ['ரத்து செய்து மீண்டும் பில்', 'रद्द कर नया बिल बनाएं'],
    'Cancel Bill': ['பில்லை ரத்து செய்', 'बिल रद्द करें'],
    'Select All': ['அனைத்தையும் தேர்', 'सभी चुनें'],
    'Upload Logo': ['லோகோ பதிவேற்று', 'लोगो अपलोड करें'],
    'Change Logo': ['லோகோ மாற்று', 'लोगो बदलें'],
    'Remove Logo': ['லோகோ அகற்று', 'लोगो हटाएं'],
    'Crop & Upload': ['வெட்டி பதிவேற்று', 'क्रॉप और अपलोड'],
    'Previous': ['முந்தைய', 'पिछला'],
    'Next': ['அடுத்த', 'अगला'],
    'Rows:': ['வரிசைகள்:', 'पंक्तियाँ:'],
    'Showing': ['காண்பிப்பது', 'दिखा रहे हैं'],
    'of': ['இல்', 'में से'],
    'entries': ['பதிவுகள்', 'प्रविष्टियाँ'],
    'products': ['பொருட்கள்', 'उत्पाद'],
    'deleted entries': ['நீக்கப்பட்ட பதிவுகள்', 'हटाई गई प्रविष्टियाँ'],
    'All': ['அனைத்தும்', 'सभी'],
    'All Records': ['அனைத்து பதிவுகள்', 'सभी रिकॉर्ड'],
    'More': ['அதிகம்', 'अधिक'],
    'Less': ['குறைவு', 'कम'],
    'Search': ['தேடு', 'खोजें'],

    // --- Status, Payment & Safe Table Tokens ---
    'Active': ['செயல்பாட்டில்', 'सक्रिय'],
    'Hidden': ['மறைந்தது', 'छिपा हुआ'],
    'Paid': ['செலுத்தப்பட்டது', 'भुगतान किया'],
    'Unpaid': ['செலுத்தப்படவில்லை', 'बकाया'],
    'Not Paid': ['செலுத்தப்படவில்லை', 'बकाया'],
    'Pending': ['நிலுவையில்', 'लंबित'],
    'Cancelled': ['ரத்து செய்யப்பட்டது', 'रद्द'],
    'Cash': ['ரொக்கம்', 'नकद'],
    'UPI': ['UPI', 'UPI'],
    'Card': ['அட்டை', 'कार्ड'],
    'Bank IMPS': ['வங்கி IMPS', 'बैंक IMPS'],
    'NetBanking': ['நெட்பேங்கிங்', 'नेटबैंकिंग'],
    'UPI / GPay': ['UPI / GPay', 'UPI / GPay'],
    'UPI / GPay / PhonePe': ['UPI / GPay / PhonePe', 'UPI / GPay / PhonePe'],
    'Debit / Credit Card': ['டெபிட் / கிரெடிட் அட்டை', 'डेबिट / क्रेडिट कार्ड'],
    'Credit / Other': ['கிரெடிட் / பிற', 'क्रेडिट / अन्य'],
    'Paid records': ['செலுத்திய பதிவுகள்', 'भुगतान रिकॉर्ड'],
    'Unpaid records': ['நிலுவை பதிவுகள்', 'बकाया रिकॉर्ड'],
    'Voided bills': ['ரத்து பில்கள்', 'रद्द बिल'],
    'Walk-in Customer': ['நேரடி வாடிக்கையாளர்', 'वॉक-इन ग्राहक'],
    'Counter Payee': ['கவுண்டர் பெறுநர்', 'काउंटर प्राप्तकर्ता'],
    'No description recorded': ['விவரம் பதிவு செய்யப்படவில்லை', 'कोई विवरण दर्ज नहीं'],
    'Unique': ['தனிப்பட்ட', 'अद्वितीय'],
    'Custom Logo Active': ['தனி லோகோ செயல்பாட்டில்', 'कस्टम लोगो सक्रिय'],
    'Showing Shop Name': ['கடை பெயர் காட்டப்படுகிறது', 'दुकान का नाम दिख रहा है'],
    'Configured in .env': ['.env-ல் அமைக்கப்பட்டுள்ளது', '.env में सेट है'],
    'Not Configured': ['அமைக்கப்படவில்லை', 'सेट नहीं है'],
    'Checking .env...': ['.env சரிபார்க்கிறது...', '.env जाँचा जा रहा है...'],
    'Preferences Active': ['அமைப்புகள் செயல்பாட்டில்', 'प्राथमिकताएं सक्रिय'],
    'Loading products...': ['பொருட்கள் ஏற்றப்படுகிறது...', 'उत्पाद लोड हो रहे हैं...'],
    'Loading types...': ['வகைகள் ஏற்றப்படுகிறது...', 'प्रकार लोड हो रहे हैं...'],

    // --- Income & Billing Page ---
    "Today's Total Income": ['இன்றைய மொத்த வருமானம்', 'आज की कुल आय'],
    'Transactions Today': ['இன்றைய பரிவர்த்தனைகள்', 'आज के लेनदेन'],
    'Bills Generated Today': ['இன்று உருவாக்கிய பில்கள்', 'आज बने बिल'],
    'Total Unpaid Bills': ['மொத்த நிலுவை பில்கள்', 'कुल बकाया बिल'],
    '100% Invoiced': ['100% பில் இடப்பட்டது', '100% चालान सहित'],
    'Time Period': ['கால அளவு', 'समय अवधि'],
    'Time & Date Filter': ['நேரம் & தேதி வடிகட்டி', 'समय और तारीख फ़िल्टर'],
    'Quick Presets': ['விரைவு தேர்வுகள்', 'त्वरित विकल्प'],
    'Quick Ranges': ['விரைவு வரம்புகள்', 'त्वरित सीमाएं'],
    'Today': ['இன்று', 'आज'],
    '7 Days': ['7 நாட்கள்', '7 दिन'],
    'Month': ['மாதம்', 'महीना'],
    'Start Date': ['தொடக்க தேதி', 'प्रारंभ तिथि'],
    'End Date': ['முடிவு தேதி', 'अंतिम तिथि'],
    'Starting Date': ['தொடக்க தேதி', 'प्रारंभ तिथि'],
    'Ending Date': ['முடிவு தேதி', 'अंतिम तिथि'],
    'Amount': ['தொகை', 'राशि'],
    'Amount Filter (₹)': ['தொகை வடிகட்டி (₹)', 'राशि फ़िल्टर (₹)'],
    'Amount Range': ['தொகை வரம்பு', 'राशि सीमा'],
    'Amount Range (₹)': ['தொகை வரம்பு (₹)', 'राशि सीमा (₹)'],
    'Min ₹': ['குறைந்தபட்சம் ₹', 'न्यूनतम ₹'],
    'Max ₹': ['அதிகபட்சம் ₹', 'अधिकतम ₹'],
    'Min (₹)': ['குறைந்தபட்சம் (₹)', 'न्यूनतम (₹)'],
    'Max (₹)': ['அதிகபட்சம் (₹)', 'अधिकतम (₹)'],
    'Payment': ['கட்டணம்', 'भुगतान'],
    'Payment: All': ['கட்டணம்: அனைத்தும்', 'भुगतान: सभी'],
    'Payment Method': ['கட்டண முறை', 'भुगतान का तरीका'],
    'Payment Modes (Cash)': ['கட்டண முறைகள் (ரொக்கம்)', 'भुगतान माध्यम (नकद)'],
    'Payment Status': ['கட்டண நிலை', 'भुगतान स्थिति'],
    'Status': ['நிலை', 'स्थिति'],
    'Status: All': ['நிலை: அனைத்தும்', 'स्थिति: सभी'],
    'Categories': ['வகைகள்', 'श्रेणियाँ'],
    'Categories: All': ['வகைகள்: அனைத்தும்', 'श्रेणियाँ: सभी'],
    'Category': ['வகை', 'श्रेणी'],
    'Filter Categories': ['வகைகளை வடிகட்டு', 'श्रेणियाँ फ़िल्टर करें'],
    'Date & Time': ['தேதி & நேரம்', 'तारीख और समय'],
    'Bill #': ['பில் #', 'बिल #'],
    'Income Type & Item': ['வருமான வகை & விவரம்', 'आय प्रकार और विवरण'],
    'Income Type': ['வருமான வகை', 'आय प्रकार'],
    'Income Classification': ['வருமான வகைப்பாடு', 'आय वर्गीकरण'],
    'Amount (₹)': ['தொகை (₹)', 'राशि (₹)'],
    'Amount / Rate (₹)': ['தொகை / விலை (₹)', 'राशि / दर (₹)'],
    'Actions': ['செயல்கள்', 'क्रियाएँ'],

    // --- Spending Details Page ---
    "Today's Total Spending": ['இன்றைய மொத்த செலவு', 'आज का कुल खर्च'],
    "This Month's Spending": ['இந்த மாத செலவு', 'इस महीने का खर्च'],
    'Expense Transactions': ['செலவு பரிவர்த்தனைகள்', 'खर्च लेनदेन'],
    'Daily burn rate': ['தினசரி செலவு விகிதம்', 'दैनिक खर्च दर'],
    'No expenses today': ['இன்று செலவு இல்லை', 'आज कोई खर्च नहीं'],
    'vs last month': ['கடந்த மாதத்துடன்', 'पिछले महीने की तुलना में'],
    'All receipts audited': ['அனைத்து ரசீதுகள் சரிபார்க்கப்பட்டன', 'सभी रसीदें जाँची गईं'],
    'Expense Category': ['செலவு வகை', 'खर्च श्रेणी'],
    'Expense Category & Payee': ['செலவு வகை & பெறுநர்', 'खर्च श्रेणी और प्राप्तकर्ता'],
    'Expense Date & Time': ['செலவு தேதி & நேரம்', 'खर्च तारीख और समय'],
    'Vendor / Payee Name (Optional)': ['கடை / பெறுநர் பெயர் (விருப்பம்)', 'विक्रेता / प्राप्तकर्ता (वैकल्पिक)'],

    // --- Income Analysis Page ---
    'Total Profit': ['மொத்த லாபம்', 'कुल लाभ'],
    'Total Spend': ['மொத்த செலவு', 'कुल खर्च'],
    'Total Spending': ['மொத்த செலவு', 'कुल खर्च'],
    'Total Revenue': ['மொத்த வருமானம்', 'कुल राजस्व'],
    'Total People': ['மொத்த வாடிக்கையாளர்கள்', 'कुल ग्राहक'],
    'vs prior period': ['முந்தைய காலத்துடன்', 'पिछली अवधि की तुलना में'],
    'expenses logged': ['செலவுகள் பதிவு', 'खर्च दर्ज'],
    'run-rate target': ['இலக்கு விகிதம்', 'लक्ष्य दर'],
    'retail customers': ['சில்லறை வாடிக்கையாளர்கள்', 'खुदरा ग्राहक'],
    'Current Period': ['நடப்பு காலம்', 'वर्तमान अवधि'],
    'Revenue, Spending & Profit Trend': ['வருமானம், செலவு & லாபப் போக்கு', 'राजस्व, खर्च और लाभ रुझान'],
    'Comparative fiscal telemetry & volume dynamics': ['வருமானம் மற்றும் செலவு ஒப்பீட்டு வரைபடம்', 'तुलनात्मक आय-व्यय ग्राफ'],
    'Daily': ['தினசரி', 'दैनिक'],
    'Weekly': ['வாராந்திர', 'साप्ताहिक'],
    'Monthly': ['மாதாந்திர', 'मासिक'],
    'Spending Breakdown': ['செலவுப் பிரிவு', 'खर्च विवरण'],
    'Revenue by Product': ['பொருள் வாரியான வருமானம்', 'उत्पाद अनुसार राजस्व'],
    'Spending Verticals': ['செலவுப் பிரிவுகள்', 'खर्च श्रेणियाँ'],
    'Operational Velocity': ['இயக்க வேகம்', 'संचालन गति'],
    'Average unit metrics and throughput telemetry': ['சராசரி அளவுகள் மற்றும் பணி வேகம்', 'औसत मेट्रिक्स और गति'],
    'Avg Revenue': ['சராசரி வருமானம்', 'औसत राजस्व'],
    'Avg Spending': ['சராசரி செலவு', 'औसत खर्च'],
    'Avg Profit': ['சராசரி லாபம்', 'औसत लाभ'],
    'Avg Customers': ['சராசரி வாடிக்கையாளர்கள்', 'औसत ग्राहक'],
    'Avg Spend / Cust.': ['சராசரி செலவு / வாடிக்.', 'औसत खर्च / ग्राहक'],
    'Busiest Period': ['மிகவும் பரபரப்பான காலம்', 'सबसे व्यस्त अवधि'],
    'Sales run-rate': ['விற்பனை விகிதம்', 'बिक्री दर'],
    'Footfall count': ['வருகை எண்ணிக்கை', 'ग्राहक संख्या'],
    'Total spend / unique': ['மொத்த செலவு / நபர்', 'कुल खर्च / व्यक्ति'],
    'Spool Activity & Print Ledger': ['பிரிண்ட் செயல்பாடு & பதிவேடு', 'प्रिंट गतिविधि और रजिस्टर'],
    'Select Year:': ['ஆண்டு தேர்வு:', 'वर्ष चुनें:'],
    'Total Activities': ['மொத்த செயல்பாடுகள்', 'कुल गतिविधियाँ'],
    'Active Output Days': ['செயல்பட்ட நாட்கள்', 'सक्रिय कार्य दिन'],
    'Peak Single Day': ['உச்ச ஒரு நாள்', 'सबसे व्यस्त दिन'],
    'spooled print jobs': ['பிரிண்ட் பணிகள்', 'प्रिंट कार्य'],
    'days with activity': ['வேலை நடந்த நாட்கள்', 'गतिविधि वाले दिन'],
    'highest monthly spool': ['அதிகபட்ச மாதாந்திர பிரிண்ட்', 'अधिकतम मासिक प्रिंट'],
    'Peak:': ['உச்சம்:', 'शीर्ष:'],
    '/ day': ['/ நாள்', '/ दिन'],
    '/ visit': ['/ வருகை', '/ विज़िट'],
    '0% margin': ['0% லாப விகிதம்', '0% मार्जिन'],
    'Sun': ['ஞா', 'रवि'], 'Mon': ['தி', 'सोम'], 'Tue': ['செ', 'मंगल'],
    'Wed': ['பு', 'बुध'], 'Thu': ['வி', 'गुरु'], 'Fri': ['வெ', 'शुक्र'], 'Sat': ['ச', 'शनि'],

    // --- Products & Types Page ---
    'Total Products': ['மொத்த பொருட்கள்', 'कुल उत्पाद'],
    'Total Income Types': ['மொத்த வருமான வகைகள்', 'कुल आय प्रकार'],
    'Total Expense Types': ['மொத்த செலவு வகைகள்', 'कुल खर्च प्रकार'],
    'Products & Services': ['பொருட்கள் & சேவைகள்', 'उत्पाद और सेवाएं'],
    'Income & Expense Types': ['வருமானம் & செலவு வகைகள்', 'आय और खर्च प्रकार'],
    'Manage products, auto IDs, active status, and chart-ready categories.': ['பொருட்கள், தானியங்கி ID, நிலை மற்றும் வகைகளை நிர்வகிக்கவும்.', 'उत्पाद, ऑटो ID, स्थिति और श्रेणियाँ प्रबंधित करें।'],
    'Add New Product or Service': ['புதிய பொருள் அல்லது சேவை சேர்', 'नया उत्पाद या सेवा जोड़ें'],
    'Product ID generates automatically (1, 2, 3, 4...). Active items appear on billing.': ['பொருள் ID தானாக (1, 2, 3, 4...) உருவாகும். செயல்பாட்டில் உள்ளவை பில்லில் காட்டும்.', 'उत्पाद ID अपने आप (1, 2, 3, 4...) बनेगी। सक्रिय उत्पाद बिल में दिखेंगे।'],
    'Product ID': ['பொருள் ID', 'उत्पाद ID'],
    'Product ID (Manual)': ['பொருள் ID (கைமுறை)', 'उत्पाद ID (मैनुअल)'],
    'Product ID (Unique Code)': ['பொருள் ID (தனிப்பட்ட குறியீடு)', 'उत्पाद ID (यूनिक कोड)'],
    'Product Name': ['பொருள் பெயர்', 'उत्पाद नाम'],
    'Product / Service Name': ['பொருள் / சேவை பெயர்', 'उत्पाद / सेवा नाम'],
    'Product Name (Dropdown)': ['பொருள் பெயர் (பட்டியல்)', 'उत्पाद नाम (ड्रॉपडाउन)'],
    'Next ID auto-assigned': ['அடுத்த ID தானாக சேர்க்கப்படும்', 'अगली ID स्वतः मिलेगी'],
    'Selectable dropdown name on billing': ['பில்லிங்கில் தேர்வு செய்யும் பெயர்', 'बिलिंग ड्रॉपडाउन में दिखने वाला नाम'],
    'Linked to active Income Types': ['செயலில் உள்ள வருமான வகைகளுடன் இணைந்தது', 'सक्रिय आय प्रकारों से जुड़ा है'],
    'Default unit rate': ['இயல்புநிலை அலகு விலை', 'डिफ़ॉल्ट इकाई दर'],
    'Price (₹)': ['விலை (₹)', 'कीमत (₹)'],
    'Click any Active pill to show/hide from billing.': ['பில்லிங்கில் காட்ட/மறைக்க செயல்பாட்டில் பொத்தானை அழுத்தவும்.', 'बिलिंग में दिखाने/छिपाने के लिए सक्रिय बटन दबाएं।'],
    'Income Types': ['வருமான வகைகள்', 'आय प्रकार'],
    'Expense Types': ['செலவு வகைகள்', 'खर्च प्रकार'],
    'Type Name': ['வகை பெயர்', 'प्रकार का नाम'],
    'Color': ['நிறம்', 'रंग'],
    'Auto Color': ['தானியங்கி நிறம்', 'ऑटो रंग'],
    'Badge Color': ['பேட்ஜ் நிறம்', 'बैज रंग'],
    'Maximin RGB': ['Maximin RGB', 'Maximin RGB'],
    'Hiding or deleting a type never breaks past sales or expenses. Old rows keep their saved text name safely in the database.': ['வகையை மறைப்பதோ நீக்குவதோ பழைய விற்பனை/செலவுகளை பாதிக்காது. பழைய பதிவுகள் பாதுகாப்பாக இருக்கும்.', 'प्रकार छिपाने या हटाने से पुराने बिल/खर्च नहीं बिगड़ते। पुराने नाम सुरक्षित रहते हैं।'],
    'Edit Income Type': ['வருமான வகையைத் திருத்து', 'आय प्रकार संपादित करें'],
    'Edit Expense Type': ['செலவு வகையைத் திருத்து', 'खर्च प्रकार संपादित करें'],
    'Edit Product / Service': ['பொருள் / சேவையைத் திருத்து', 'उत्पाद / सेवा संपादित करें'],
    'Billing Status': ['பில்லிங் நிலை', 'बिलिंग स्थिति'],
    'Active (Visible on Billing)': ['செயல்பாட்டில் (பில்லில் தெரியும்)', 'सक्रिय (बिल में दिखेगा)'],
    'Hidden (Not on Billing)': ['மறைந்தது (பில்லில் தெரியாது)', 'छिपा हुआ (बिल में नहीं दिखेगा)'],
    'Live Preview': ['நேரடி முன்னோட்டம்', 'लाइव प्रीव्यू'],

    // --- Recycle Bin Page ---
    'Income Billing': ['வருமான பில்லிங்', 'आय बिलिंग'],
    'Deleted invoices & counter receipts': ['நீக்கப்பட்ட பில்கள் & கவுண்டர் ரசீதுகள்', 'हटाए गए बिल और रसीदें'],
    'Deleted shop & operating expenses': ['நீக்கப்பட்ட கடை & இயக்கச் செலவுகள்', 'हटाए गए दुकान व संचालन खर्च'],
    'Deleted Records': ['நீக்கப்பட்ட பதிவுகள்', 'हटाए गए रिकॉर्ड'],
    'Income Billing Trash': ['வருமான பில்லிங் தொட்டி', 'आय बिलिंग कचरा'],
    'Spending Details Trash': ['செலவு விவரங்கள் தொட்டி', 'खर्च विवरण कचरा'],
    'Complete Original Data Preserved': ['அனைத்து அசல் தரவும் பாதுகாக்கப்பட்டது', 'पूरा मूल डेटा सुरक्षित है'],
    'Deleted Date': ['நீக்கிய தேதி', 'हटाने की तारीख'],
    'Deleted Date Range': ['நீக்கிய தேதி வரம்பு', 'हटाने की तारीख सीमा'],
    'Deletion ID': ['நீக்கம் ID', 'डिलीट ID'],
    'Deleted At': ['நீக்கிய நேரம்', 'हटाने का समय'],
    'Tx Code': ['பரிவர்த்தனை எண்', 'लेनदेन कोड'],
    'Expense Code': ['செலவு எண்', 'खर्च कोड'],
    'Original Date': ['அசல் தேதி', 'मूल तारीख'],
    'Customer': ['வாடிக்கையாளர்', 'ग्राहक'],
    'Payee': ['பெறுநர்', 'प्राप्तकर्ता'],
    'Recycle Bin is Empty': ['மறுசுழற்சி தொட்டி காலியாக உள்ளது', 'रीसायकल बिन खाली है'],
    'No deleted records in this category. Any records deleted from the application will be safely stored and preserved here.': ['இந்தப் பிரிவில் நீக்கப்பட்ட பதிவுகள் இல்லை. நீக்கப்படும் பதிவுகள் இங்கு பாதுகாப்பாக சேமிக்கப்படும்.', 'इस श्रेणी में कोई हटाए गए रिकॉर्ड नहीं हैं। हटाए गए रिकॉर्ड यहां सुरक्षित रहेंगे।'],
    'Deleted Record Snapshot': ['நீக்கப்பட்ட பதிவின் விவரம்', 'हटाए गए रिकॉर्ड का विवरण'],
    'Deleted Record Details': ['நீக்கப்பட்ட பதிவு விவரங்கள்', 'हटाए गए रिकॉर्ड का विवरण'],
    'Auto-Delete': ['தானியங்கி நீக்கம்', 'ऑटो-डिलीट'],
    'Auto-Deletes On': ['தானாக நீங்கும் தேதி', 'ऑटो-डिलीट तारीख'],
    'Original Row ID': ['அசல் வரிசை ID', 'मूल पंक्ति ID'],
    'Payee / Vendor': ['பெறுநர் / கடை', 'प्राप्तकर्ता / विक्रेता'],
    'Tx Number': ['பரிவர்த்தனை எண்', 'लेनदेन संख्या'],
    'Code': ['குறியீடு', 'कोड'],
    'Restore anytime before expiry': ['காலாவதி முன் எப்போதும் மீட்டெடுக்கலாம்', 'समय समाप्त होने से पहले कभी भी वापस लाएं'],
    'No notes recorded': ['குறிப்புகள் இல்லை', 'कोई नोट दर्ज नहीं'],
    'Deletion ID & Timestamp Details': ['நீக்கம் ID & நேர விவரங்கள்', 'डिलीट ID और समय विवरण'],
    'Original Identifier': ['அசல் அடையாள எண்', 'मूल पहचान संख्या'],
    'Customer / Payee': ['வாடிக்கையாளர் / பெறுநர்', 'ग्राहक / प्राप्तकर्ता'],
    'Preserved Bill Line Items': ['பாதுகாக்கப்பட்ட பில் பொருட்கள்', 'सुरक्षित बिल आइटम'],
    'Notes': ['குறிப்புகள்', 'नोट्स'],
    'Description': ['விவரம்', 'विवरण'],
    'Description (Optional)': ['விவரம் (விருப்பம்)', 'विवरण (वैकल्पिक)'],

    // --- Settings Page (Extras not yet tagged) ---
    'UI Settings & Preferences': ['UI அமைப்புகள் & விருப்பங்கள்', 'UI सेटिंग्स और प्राथमिकताएं'],
    'Customize text typography, theme appearance (Light / Dark), accent color, contrast, and language.': ['எழுத்து நடை, தீம் (லைட் / டார்க்), நிறம், மாறுபாடு மற்றும் மொழியைத் தேர்வு செய்க.', 'फ़ॉन्ट, थीम (लाइट / डार्क), रंग, कंट्रास्ट और भाषा अनुकूलित करें।'],
    'Light Mode': ['லைட் மோட்', 'लाइट मोड'],
    'Dark Mode': ['டார்க் மோட்', 'डार्क मोड'],
    'Auto': ['ஆட்டோ', 'ऑटो'],
    'Text Controls': ['எழுத்து கட்டுப்பாடுகள்', 'टेक्स्ट नियंत्रण'],
    'Font': ['எழுத்துரு', 'फ़ॉन्ट'],
    'Select your preferred font for Sri Sakthi Xerox.': ['ஸ்ரீ சக்தி ஜெராக்ஸ் செயலிக்கான விருப்ப எழுத்துருவைத் தேர்ந்தெடுக்கவும்.', 'श्री शक्ति ज़ेरॉक्स के लिए अपना पसंदीदा फ़ॉन्ट चुनें।'],
    'Text Size': ['எழுத்து அளவு', 'टेक्स्ट आकार'],
    'Adjust text size for better readability and comfortable viewing.': ['எளிதாக வாசிக்க எழுத்து அளவை சரிசெய்யவும்.', 'बेहतर पठनीयता के लिए टेक्स्ट का आकार समायोजित करें।'],
    'Text Spacing': ['எழுத்து இடைவெளி', 'टेक्स्ट अंतराल'],
    'Customize the text spacing for improved readability and visual clarity.': ['தெளிவான காட்சிக்கு எழுத்து இடைவெளியை மாற்றவும்.', 'स्पष्ट दृश्यता के लिए अक्षरों के बीच अंतराल चुनें।'],
    'UI Appearance Controls': ['தோற்ற கட்டுப்பாடுகள்', 'UI दिखावट नियंत्रण'],
    'User Interface Mode': ['பயனர் இடைமுக பயன்முறை', 'यूज़र इंटरफ़ेस मोड'],
    'Choose from a preferred light or dark mode, or let the system decide based on time.': ['லைட், டார்க் அல்லது நேரத்திற்கு ஏற்ப ஆட்டோ பயன்முறையைத் தேர்ந்தெடுக்கவும்.', 'लाइट, डार्क या समय के अनुसार ऑटो मोड चुनें।'],
    'Accent Color': ['முதன்மை நிறம்', 'एक्सेंट रंग'],
    'Select a desired accent color to use in Sri Sakthi Xerox.': ['செயலியில் பயன்படுத்த விரும்பும் நிறத்தைத் தேர்ந்தெடுக்கவும்.', 'ऐप के लिए अपना पसंदीदा मुख्य रंग चुनें।'],
    'Contrast Level': ['மாறுபாடு நிலை', 'कंट्रास्ट स्तर'],
    'Boost border definition and text contrast for maximum clarity.': ['எழுத்து மற்றும் எல்லைகளின் தெளிவை அதிகரிக்கவும்.', 'स्पष्टता के लिए बॉर्डर और टेक्स्ट कंट्रास्ट बढ़ाएं।'],
    'Localization Controls': ['மொழி கட்டுப்பாடுகள்', 'स्थानीयकरण नियंत्रण'],
    'Language Selection': ['மொழி தேர்வு', 'भाषा चयन'],
    'Use Sri Sakthi Xerox in your preferred language for a personalized experience.': ['நீங்கள் விரும்பும் மொழியில் ஸ்ரீ சக்தி ஜெராக்ஸைப் பயன்படுத்தவும்.', 'व्यक्तिगत अनुभव के लिए अपनी पसंदीदा भाषा में उपयोग करें।'],

    // --- Admin Terminal Page ---
    'Shop Information & Bill Configuration': ['கடை விவரம் & பில் அமைப்பு', 'दुकान जानकारी और बिल सेटिंग'],
    'These details appear at the top of customer print receipts.': ['இந்த விவரங்கள் வாடிக்கையாளர் பில் ரசீதின் மேலே தோன்றும்.', 'ये विवरण ग्राहक रसीद के ऊपर दिखाई देंगे।'],
    'Company Logo & Brand Identity': ['நிறுவன லோகோ & பிராண்ட்', 'कंपनी लोगो और ब्रांड पहचान'],
    'Upload PNG, JPG, or WEBP (max 3 MB). If no logo is uploaded, your shop name shows everywhere and on printed bills.': ['PNG, JPG அல்லது WEBP (அதிகபட்சம் 3 MB). லோகோ இல்லையெனில் கடை பெயர் எல்லா இடங்களிலும் தோன்றும்.', 'PNG, JPG या WEBP (अधिकतम 3 MB)। लोगो न होने पर दुकान का नाम सब जगह दिखेगा।'],
    'Shop Name': ['கடை பெயர்', 'दुकान का नाम'],
    'Tagline': ['துணை வாசகம்', 'टैगलाइन'],
    'Shop Address': ['கடை முகவரி', 'दुकान का पता'],
    'Contact Phone': ['தொடர்பு எண்', 'संपर्क फ़ोन'],
    'Bill Prefix': ['பில் முன்னொட்டு', 'बिल उपसर्ग'],
    'Bill Prefix (e.g. BL)': ['பில் முன்னொட்டு (எ.கா. BL)', 'बिल उपसर्ग (जैसे BL)'],
    'GST / Tax Number': ['GST / வரி எண்', 'GST / कर नंबर'],
    'Printer Model': ['பிரிண்டர் மாடல்', 'प्रिंटर मॉडल'],
    'Terminal ID': ['டெர்மினல் ID', 'टर्मिनल ID'],
    'Email Billing Credentials (.env)': ['மின்னஞ்சல் பில்லிங் (.env)', 'ईमेल बिलिंग विवरण (.env)'],
    'Sender Mail ID': ['அனுப்புநர் மின்னஞ்சல்', 'भेजने वाले का ईमेल'],
    'Mail Password / App Password': ['மின்னஞ்சல் கடவுச்சொல் / App Password', 'ईमेल पासवर्ड / ऐप पासवर्ड'],
    'SMTP Server Host': ['SMTP சர்வர் முகவரி', 'SMTP सर्वर होस्ट'],
    'SMTP Port': ['SMTP போர்ட்', 'SMTP पोर्ट'],
    'Saved securely in .env as MAIL_PASSWORD': ['.env-ல் MAIL_PASSWORD என பாதுகாப்பாக சேமிக்கப்படும்', '.env में MAIL_PASSWORD के रूप में सुरक्षित सहेजा जाता है'],
    'Used to email image-converted PDF invoices to customers. For Gmail accounts, use a 16-character Google App Password.': ['படத்திலிருந்து மாற்றிய PDF பில்களை வாடிக்கையாளருக்கு அனுப்ப பயன்படும். Gmail-க்கு 16 எழுத்து App Password பயன்படுத்தவும்.', 'इमेज से बने PDF बिल ग्राहकों को ईमेल करने के लिए। Gmail के लिए 16-अक्षर का App Password उपयोग करें।'],
    'Stored directly in your project': ['உங்கள் திட்டத்தில் நேரடியாக சேமிக்கப்படும்', 'आपके प्रोजेक्ट में सीधे सहेजा गया'],
    'Crop Company Logo': ['லோகோவை வெட்டுக', 'कंपनी लोगो क्रॉप करें'],
    'Drag to move and use zoom to fit your logo neatly.': ['லோகோவை அழகாகப் பொருத்த இழுத்து ஜூம் செய்யவும்.', 'लोगो फिट करने के लिए खींचें और ज़ूम करें।'],
    'Crop Shape': ['வெட்டு வடிவம்', 'क्रॉप आकार'],
    'Wide (2:1)': ['அகலம் (2:1)', 'चौड़ा (2:1)'],
    'Square (1:1)': ['சதுரம் (1:1)', 'वर्ग (1:1)'],
    'Card (4:3)': ['அட்டை (4:3)', 'कार्ड (4:3)'],

    // --- Modals & Bill Preview ---
    'New Income Entry': ['புதிய வருமானப் பதிவு', 'नई आय प्रविष्टि'],
    'Edit Income Entry': ['வருமானப் பதிவைத் திருத்து', 'आय प्रविष्टि संपादित करें'],
    'Record Shop Expense': ['கடை செலவு பதிவு', 'दुकान खर्च दर्ज करें'],
    'Edit Shop Expense': ['கடை செலவைத் திருத்து', 'दुकान खर्च संपादित करें'],
    'Create Customer Invoice': ['வாடிக்கையாளர் பில் உருவாக்கு', 'ग्राहक चालान बनाएं'],
    'Bill Preview & Export': ['பில் முன்னோட்டம் & ஏற்றுமதி', 'बिल प्रीव्यू और निर्यात'],
    'Bill → Image → PDF Ready': ['பில் → படம் → PDF தயார்', 'बिल → छवि → PDF तैयार'],
    'Customer Name': ['வாடிக்கையாளர் பெயர்', 'ग्राहक का नाम'],
    'Customer Phone': ['வாடிக்கையாளர் எண்', 'ग्राहक फ़ोन'],
    'Customer Email': ['வாடிக்கையாளர் மின்னஞ்சல்', 'ग्राहक ईमेल'],
    'Customer:': ['வாடிக்கையாளர்:', 'ग्राहक:'],
    'Discount (₹)': ['தள்ளுபடி (₹)', 'छूट (₹)'],
    'Discount:': ['தள்ளுபடி:', 'छूट:'],
    'Extra Charges / GST (₹)': ['கூடுதல் கட்டணம் / GST (₹)', 'अतिरिक्त शुल्क / GST (₹)'],
    'Extra / GST:': ['கூடுதல் / GST:', 'अतिरिक्त / GST:'],
    'Subtotal:': ['துணை மொத்தம்:', 'उप-कुल:'],
    'Grand Total:': ['மொத்த தொகை:', 'कुल योग:'],
    'Total Net Amount': ['நிகர மொத்த தொகை', 'कुल शुद्ध राशि'],
    'Total Amount': ['மொத்த தொகை', 'कुल राशि'],
    'Total Quantity:': ['மொத்த அளவு:', 'कुल मात्रा:'],
    'Calculated Amount:': ['கணக்கிட்ட தொகை:', 'कुल राशि:'],
    'Item Name': ['பொருள் பெயர்', 'आइटम नाम'],
    'Qty': ['அளவு', 'मात्रा'],
    'Quantity': ['அளவு', 'मात्रा'],
    'Rate': ['விலை', 'दर'],
    'Rate (₹)': ['விலை (₹)', 'दर (₹)'],
    'Line Total': ['மொத்தம்', 'कुल'],
    'Add Service / Item': ['சேவை / பொருள் சேர்', 'सेवा / आइटम जोड़ें'],
    'Select from dropdown or enter Product ID': ['பட்டியலில் இருந்து தேர் அல்லது பொருள் ID இடு', 'ड्रॉपडाउन से चुनें या उत्पाद ID लिखें'],
    '-- Select Product / Service --': ['-- பொருள் / சேவையைத் தேர் --', '-- उत्पाद / सेवा चुनें --'],
    'This bill is locked. Only Payment Method & Status can be updated.': ['இந்தப் பில் பூட்டப்பட்டுள்ளது. கட்டண முறை & நிலையை மட்டுமே மாற்றலாம்.', 'यह बिल लॉक है। केवल भुगतान तरीका और स्थिति बदली जा सकती है।'],
    'Thank you for your business!': ['தங்கள் வருகைக்கு நன்றி!', 'आपके व्यापार के लिए धन्यवाद!'],
    'Move to Recycle Bin?': ['மறுசுழற்சி தொட்டிக்கு நகர்த்தவா?', 'रीसायकल बिन में भेजें?'],
    'Delete Product?': ['பொருளை நீக்கவா?', 'उत्पाद हटाएं?'],
    'Delete Forever?': ['நிரந்தரமாக நீக்கவா?', 'हमेशा के लिए हटाएं?'],
    'Restore Record?': ['பதிவை மீட்டெடுக்கவா?', 'रिकॉर्ड पुनर्स्थापित करें?'],
    'Restore All Records?': ['அனைத்துப் பதிவுகளையும் மீட்டெடுக்கவா?', 'सभी रिकॉर्ड पुनर्स्थापित करें?'],
    'Empty Recycle Bin?': ['மறுசுழற்சி தொட்டியைக் காலி செய்யவா?', 'रीसायकल बिन खाली करें?'],
    'Remove Company Logo?': ['நிறுவன லோகோவை அகற்றவா?', 'कंपनी लोगो हटाएं?'],
    'This item moves to Recycle Bin. You can restore it any time.': ['இந்தப் பதிவு மறுசுழற்சி தொட்டிக்கு செல்லும். எப்போதும் மீட்டெடுக்கலாம்.', 'यह रिकॉर्ड रीसायकल बिन में जाएगा। कभी भी वापस ला सकते हैं।'],
    'This cannot be undone.': ['இதை மாற்ற முடியாது.', 'इसे वापस नहीं किया जा सकता।'],
    'Past records will keep their saved name text safely.': ['பழைய பதிவுகளில் சேமித்த பெயர் பாதுகாப்பாக இருக்கும்.', 'पुराने रिकॉर्ड में नाम सुरक्षित रहेगा।'],
    'Remove this item from your catalog. Past bills keep their saved name and price.': ['இந்தப் பொருளைப் பட்டியலில் இருந்து நீக்கு. பழைய பில்கள் பாதுகாப்பாக இருக்கும்.', 'इस आइटम को सूची से हटाएं। पुराने बिल सुरक्षित रहेंगे।'],
    'Your shop name will show in the sidebar and on all printed bills.': ['பக்கப்பட்டியிலும் அச்சுப் பில்களிலும் கடை பெயர் தோன்றும்.', 'साइडबार और सभी बिलों पर दुकान का नाम दिखेगा।'],
    'Put this record back in your active ledger list.': ['இந்தப் பதிவை மீண்டும் செயல்பாட்டுப் பட்டியலில் சேர்.', 'इस रिकॉर्ड को वापस सक्रिय सूची में रखें।'],
    'Remove this record from Recycle Bin for good.': ['இந்தப் பதிவை மறுசுழற்சி தொட்டியிலிருந்து நிரந்தரமாக நீக்கு.', 'इस रिकॉर्ड को रीसायकल बिन से हमेशा के लिए हटाएं।'],
  };

  // Placeholders & Tooltips dictionary
  const ATTRS = {
    'Search customer, bill #, item...': ['வாடிக்கையாளர், பில் #, பொருள் தேடு...', 'ग्राहक, बिल #, आइटम खोजें...'],
    'Search payee, item, invoice #...': ['பெறுநர், பொருள், பில் # தேடு...', 'प्राप्तकर्ता, आइटम, बिल # खोजें...'],
    'Search by ID or product name...': ['ID அல்லது பொருள் பெயரில் தேடு...', 'ID या उत्पाद नाम से खोजें...'],
    'Search ID, Tx/Exp #, name...': ['ID, Tx/Exp #, பெயர் தேடு...', 'ID, Tx/Exp #, नाम खोजें...'],
    'Service / Item description (e.g. 50 A4 Xerox B&W)': ['சேவை / பொருள் விவரம் (எ.கா. 50 A4 ஜெராக்ஸ்)', 'सेवा / आइटम विवरण (जैसे 50 A4 ज़ेरॉक्स)'],
    'Customer email to send PDF (e.g. client@gmail.com)': ['PDF அனுப்ப வாடிக்கையாளர் மின்னஞ்சல்', 'PDF भेजने के लिए ग्राहक ईमेल'],
    'Enter password or App Password': ['கடவுச்சொல் அல்லது App Password உள்ளிடவும்', 'पासवर्ड या App Password लिखें'],
    'No limit': ['வரம்பு இல்லை', 'कोई सीमा नहीं'],
    'Optional': ['விருப்பம்', 'वैकल्पिक'],
    'Any': ['எதுவும்', 'कोई भी'],
    '₹ Amount': ['₹ தொகை', '₹ राशि'],
    'e.g. Walk-in Customer': ['எ.கா. நேரடி வாடிக்கையாளர்', 'जैसे वॉक-इन ग्राहक'],
    'e.g. Glossy Photo Paper A4': ['எ.கா. கிளாஸி போட்டோ தாள் A4', 'जैसे ग्लॉसी फोटो पेपर A4'],
    'e.g. Lamination': ['எ.கா. லேமினேஷன்', 'जैसे लैमिनेशन'],
    'e.g. Internet Bill': ['எ.கா. இணைய கட்டணம்', 'जैसे इंटरनेट बिल'],
    'e.g. Sri Balaji Paper Mart': ['எ.கா. ஸ்ரீ பாலாஜி பேப்பர் மார்ட்', 'जैसे श्री बालाजी पेपर मार्ट'],
    'e.g. JK Copier Paper A4 (5 boxes)': ['எ.கா. JK பேப்பர் A4 (5 பெட்டி)', 'जैसे JK पेपर A4 (5 बॉक्स)'],
    'Toggle Light / Dark Mode': ['லைட் / டார்க் மோட் மாற்று', 'लाइट / डार्क मोड बदलें'],
    'Open Settings & UI Preferences': ['அமைப்புகள் & விருப்பங்களைத் திற', 'सेटिंग्स और प्राथमिकताएं खोलें'],
    'Open Shop Information, Bill & Email Configuration': ['கடை, பில் & மின்னஞ்சல் அமைப்பைத் திற', 'दुकान, बिल व ईमेल सेटिंग खोलें'],
    'Reset Filters': ['வடிகட்டல்களை மீட்டமை', 'फ़िल्टर रीसेट करें'],
    'Show / Hide Password': ['கடவுச்சொல்லைக் காட்டு / மறை', 'पासवर्ड दिखाएं / छिपाएं'],
    'Pick next farthest unused color': ['அடுத்த தனித்துவ நிறத்தைத் தேர்', 'अगला अलग रंग चुनें'],
    'Auto-suggested distinct color — click to customize': ['தானியங்கி நிறம் — மாற்ற அழுத்தவும்', 'ऑटो रंग — बदलने के लिए दबाएं'],
    'Download Bill PNG Image': ['பில் PNG படம் பதிவிறக்கு', 'बिल PNG छवि डाउनलोड करें'],
    'Convert Bill Image to PDF & Download': ['பில்லை PDF ஆக மாற்றி பதிவிறக்கு', 'बिल को PDF में बदलकर डाउनलोड करें'],
    'Generate bill and directly open print preview': ['பில் உருவாக்கி உடனே முன்னோட்டம் திற', 'बिल बनाकर तुरंत प्रिंट प्रीव्यू खोलें'],
    'Edit product': ['பொருளைத் திருத்து', 'उत्पाद संपादित करें'],
    'Delete product': ['பொருளை நீக்கு', 'उत्पाद हटाएं'],
    'Edit Type': ['வகையைத் திருத்து', 'प्रकार संपादित करें'],
    'Delete Type': ['வகையை நீக்கு', 'प्रकार हटाएं'],
    'Edit transaction': ['பரிவர்த்தனையைத் திருத்து', 'लेनदेन संपादित करें'],
    'View & Print Bill': ['பில் காண்க & அச்சிடு', 'बिल देखें और प्रिंट करें'],
    'View Preserved Original Data': ['அசல் தரவைக் காண்க', 'मूल डेटा देखें'],
    'Restore to Active Records': ['செயல்பாட்டுப் பட்டியலுக்கு மீட்டெடு', 'सक्रिय रिकॉर्ड में वापस लाएं'],
    'Delete Permanently': ['நிரந்தரமாக நீக்கு', 'स्थायी रूप से हटाएं'],
    'Blue': ['நீலம்', 'नीला'],
    'Crimson': ['கருஞ்சிவப்பு', 'गहरा लाल'],
    'Emerald Green': ['பச்சை', 'हरा'],
    'Amber Gold': ['பொன் மஞ்சள்', 'सुनहरा पीला'],
    'Purple': ['ஊதா', 'बैंगनी'],
    'Orange': ['ஆரஞ்சு', 'नारंगी'],
    'Custom Color': ['தனிப்பட்ட நிறம்', 'कस्टम रंग'],
    'Compact': ['நெருக்கமானது', 'सघन'],
    'Default': ['இயல்புநிலை', 'डिफ़ॉल्ट'],
    'Wide': ['அகலம்', 'चौड़ा'],
    'Extra Wide': ['மிக அகலம்', 'अति चौड़ा'],
  };

  // Safe whitelist of tokens allowed to translate inside <tbody> rows (never translates customer/item names!)
  const TBODY_SAFE = new Set([
    'Active', 'Hidden', 'Paid', 'Unpaid', 'Not Paid', 'Pending', 'Cancelled',
    'Cash', 'UPI', 'Card', 'Bank IMPS', 'NetBanking',
    'Walk-in Customer', 'Counter Payee', 'No description recorded',
    'No products found matching the selected filters.',
    'No types added yet.',
    'Edit', 'Delete', 'Restore', 'View', 'Print', 'Cancel Bill',
  ]);

  const PATTERNS = [
    // "• 15 active • 0 hidden"
    { re: /^•\s*(\d+)\s+active\s*•\s*(\d+)\s+hidden$/i, fn: (m, l) => l === 'ta' ? `• ${m[1]} செயல் • ${m[2]} மறைவு` : `• ${m[1]} सक्रिय • ${m[2]} छिपे` },
    // "0 unpaid bills"
    { re: /^(\d+)\s+unpaid\s+bills?$/i, fn: (m, l) => l === 'ta' ? `${m[1]} நிலுவை பில்கள்` : `${m[1]} बकाया बिल` },
    // "0 Cash"
    { re: /^(\d+)\s+Cash$/i, fn: (m, l) => l === 'ta' ? `${m[1]} ரொக்கம்` : `${m[1]} नकद` },
    // "3 Income • 8 Expense"
    { re: /^(\d+)\s+Income\s*•\s*(\d+)\s+Expense$/i, fn: (m, l) => l === 'ta' ? `${m[1]} வருமானம் • ${m[2]} செலவு` : `${m[1]} आय • ${m[2]} खर्च` },
    // "Showing 8 deleted records (Page 1 of 1)"
    { re: /^Showing\s+(\d+)\s+deleted\s+records?\s*\(Page\s+(\d+)\s+of\s+(\d+)\)$/i, fn: (m, l) => l === 'ta' ? `${m[1]} நீக்கப்பட்ட பதிவுகள் (பக்கம் ${m[2]} / ${m[3]})` : `${m[1]} हटाए गए रिकॉर्ड (पृष्ठ ${m[2]} / ${m[3]})` },
    // "Showing 0 deleted records"
    { re: /^Showing\s+(\d+)\s+deleted\s+records?$/i, fn: (m, l) => l === 'ta' ? `${m[1]} நீக்கப்பட்ட பதிவுகள்` : `${m[1]} हटाए गए रिकॉर्ड` },
    // "1 - 10" -> unchanged, "0 items (0 units)"
    { re: /^(\d+)\s+items?\s*\((\d+)\s+units?\)$/i, fn: (m, l) => l === 'ta' ? `${m[1]} பொருட்கள் (${m[2]} அலகுகள்)` : `${m[1]} आइटम (${m[2]} इकाइयाँ)` },
    { re: /^(\d+)\s+jobs?\s+recorded$/i, fn: (m, l) => l === 'ta' ? `${m[1]} பணிகள் பதிவு` : `${m[1]} कार्य दर्ज` },
    // "Empty Income Billing" / "Restore All Spending Details"
    { re: /^Empty\s+Income Billing$/i, fn: (m, l) => l === 'ta' ? 'வருமான தொட்டியைக் காலி செய்' : 'आय बिलिंग खाली करें' },
    { re: /^Empty\s+Spending Details$/i, fn: (m, l) => l === 'ta' ? 'செலவு தொட்டியைக் காலி செய்' : 'खर्च विवरण खाली करें' },
    { re: /^Restore All\s+Income Billing$/i, fn: (m, l) => l === 'ta' ? 'அனைத்து வருமானத்தையும் மீட்டெடு' : 'सभी आय पुनर्स्थापित करें' },
    { re: /^Restore All\s+Spending Details$/i, fn: (m, l) => l === 'ta' ? 'அனைத்து செலவையும் மீட்டெடு' : 'सभी खर्च पुनर्स्थापित करें' },
    // "Categories (2)" / "Payment (1)"
    { re: /^Categories\s*\((\d+)\)$/i, fn: (m, l) => l === 'ta' ? `வகைகள் (${m[1]})` : `श्रेणियाँ (${m[1]})` },
    { re: /^Payment\s*\((\d+)\)$/i, fn: (m, l) => l === 'ta' ? `கட்டணம் (${m[1]})` : `भुगतान (${m[1]})` },
    // "Recycle Bin filters reset" / "Income filters reset to default"
    { re: /^Recycle Bin filters reset$/i, fn: (m, l) => l === 'ta' ? 'மறுசுழற்சி தொட்டி வடிகட்டல் மீட்டமைக்கப்பட்டது' : 'रीसायकल बिन फ़िल्टर रीसेट हुए' },
    { re: /^Income filters reset to default$/i, fn: (m, l) => l === 'ta' ? 'வருமான வடிகட்டல்கள் மீட்டமைக்கப்பட்டன' : 'आय फ़िल्टर रीसेट हुए' },
    { re: /^Spending filters reset.*$/i, fn: (m, l) => l === 'ta' ? 'செலவு வடிகட்டல்கள் மீட்டமைக்கப்பட்டன' : 'खर्च फ़िल्टर रीसेट हुए' },
    { re: /^Catalog filters reset$/i, fn: (m, l) => l === 'ta' ? 'பொருள் வடிகட்டல்கள் மீட்டமைக்கப்பட்டன' : 'उत्पाद फ़िल्टर रीसेट हुए' },
    { re: /^Catalog filters applied$/i, fn: (m, l) => l === 'ta' ? 'பொருள் வடிகட்டல்கள் இயக்கப்பட்டன' : 'उत्पाद फ़िल्टर लागू हुए' },
    { re: /^Recycle Bin refreshed\.?$/i, fn: (m, l) => l === 'ta' ? 'மறுசுழற்சி தொட்டி புதுப்பிக்கப்பட்டது.' : 'रीसायकल बिन रीफ़्रेश हुआ।' },
    // "Paid by UPI"
    { re: /^Paid by (.+)$/i, fn: (m, l) => l === 'ta' ? `${m[1]} மூலம் செலுத்தப்பட்டது` : `${m[1]} से भुगतान` },
    // "Bill #BL-2026-1001 (Auto-Generated)"
    { re: /^Bill #(.+?) \(Auto-Generated\)$/i, fn: (m, l) => l === 'ta' ? `பில் #${m[1]} (தானியங்கி)` : `बिल #${m[1]} (ऑटो)` },
    // "Restored all X records to Income Billing"
    { re: /^Restored all (\d+) records? to (Income Billing|Spending Details)$/i, fn: (m, l) => {
      const target = m[2] === 'Income Billing' ? (l === 'ta' ? 'வருமானம்' : 'आय बिलिंग') : (l === 'ta' ? 'செலவுகள்' : 'खर्च विवरण');
      return l === 'ta' ? `${m[1]} பதிவுகள் ${target}-க்கு மீட்டெடுக்கப்பட்டன` : `${m[1]} रिकॉर्ड ${target} में वापस आए`;
    }},
    // "10 Income Billing" / "1 Spending Details"
    { re: /^(\d+)\s+(Income Billing|Spending Details)$/i, fn: (m, l) => {
      const target = m[2] === 'Income Billing' ? (l === 'ta' ? 'வருமான பில்லிங்' : 'आय बिलिंग') : (l === 'ta' ? 'செலவு விவரங்கள்' : 'खर्च विवरण');
      return `${m[1]} ${target}`;
    }},
    // "+1975% vs yesterday" / "-4.2% vs yesterday"
    { re: /^([+-]?[\d.]+%)\s+vs\s+yesterday$/i, fn: (m, l) => l === 'ta' ? `${m[1]} நேற்றுடன்` : `${m[1]} कल से` },
    // "4 UPI • 2 Cash" / "2 Cash • 1 Card"
    { re: /^\d+\s+(?:UPI|Cash|Card)(?:\s*•\s*\d+\s+(?:UPI|Cash|Card))*$/i, fn: (m, l) => m[0].replace(/\bCash\b/g, l === 'ta' ? 'ரொக்கம்' : 'नकद').replace(/\bCard\b/g, l === 'ta' ? 'அட்டை' : 'कार्ड') },
    // "Auto" pill fallback inside #new-prod-code (already matched above)
  ];

  const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'CODE', 'PRE', 'TEXTAREA', 'OPTION']);
  const SKIP_SELECTORS = [
    '.material-symbols-outlined',
    '[data-i18n]',
    '[data-i18n-skip]',
    '#sidebar-shop-name',
    '#admin-logo-preview-wrap',
    '#modal-brand-shop-name',
    '#preview-shop-name',
    '#preview-shop-address',
    '#preview-shop-phone',
    '#admin-page-title',
    '#admin-terminal-badge',
    '#recycle-detail-desc',
    '#recycle-detail-party',
    '#recycle-detail-notes',
    '#recycle-detail-ident',
    '#recycle-detail-del-id',
  ].join(',');

  let _observer = null;
  let _isTranslating = false;
  let _rafScheduled = false;

  function _idx(lang) {
    return lang === 'ta' ? 0 : (lang === 'hi' ? 1 : -1);
  }

  function translatePhrase(raw, lang) {
    const useLang = lang || localStorage.getItem('app_language') || 'en';
    const idx = _idx(useLang);
    if (idx < 0 || !raw) return raw;
    const trimmed = String(raw).replace(/\s+/g, ' ').trim();
    if (!trimmed) return raw;
    const hit = PHRASES[trimmed] || ATTRS[trimmed];
    if (hit) return hit[idx];
    for (const pat of PATTERNS) {
      const m = trimmed.match(pat.re);
      if (m) return pat.fn(m, useLang);
    }
    return raw;
  }

  function _shouldSkipElement(el) {
    if (!el || el.nodeType !== 1) return true;
    if (SKIP_TAGS.has(el.tagName)) return true;
    if (el.id === 'header-title' && typeof state !== 'undefined' && state.activePage === 'admin') return true;
    if (el.closest && el.closest(SKIP_SELECTORS)) return true;
    return false;
  }

  function _translateTextNode(node, lang) {
    const parent = node.parentElement;
    if (!parent || _shouldSkipElement(parent)) return;
    if (node.__i18nOrig === undefined) {
      const raw = node.nodeValue || '';
      const trimmed = raw.replace(/\s+/g, ' ').trim();
      if (!trimmed || !/[A-Za-z]/.test(trimmed)) return;
      node.__i18nOrig = raw;
    }

    const orig = node.__i18nOrig;
    const trimmed = orig.replace(/\s+/g, ' ').trim();
    if (!trimmed) return;

    // Protect customer/product/description strings inside <tbody>
    if (parent.closest && parent.closest('tbody')) {
      if (!TBODY_SAFE.has(trimmed)) return;
    }

    if (lang === 'en') {
      if (node.nodeValue !== orig) node.nodeValue = orig;
      return;
    }

    const translated = translatePhrase(trimmed, lang);
    if (translated !== trimmed) {
      const lead = (orig.match(/^\s*/) || [''])[0];
      const trail = (orig.match(/\s*$/) || [''])[0];
      const nextVal = lead + translated + trail;
      if (node.nodeValue !== nextVal) node.nodeValue = nextVal;
    }
  }

  function _translateElementAttrs(el, lang) {
    if (!el || el.nodeType !== 1 || el.hasAttribute('data-i18n-skip')) return;
    if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
      const ph = el.getAttribute('placeholder');
      if (ph !== null || el.dataset.i18nOrigPh !== undefined) {
        if (el.dataset.i18nOrigPh === undefined) el.dataset.i18nOrigPh = ph;
        const origPh = el.dataset.i18nOrigPh;
        const nextPh = lang === 'en' ? origPh : translatePhrase(origPh, lang);
        if (el.getAttribute('placeholder') !== nextPh) el.setAttribute('placeholder', nextPh);
      }
    }
    const ti = el.getAttribute('title');
    if (ti !== null || el.dataset.i18nOrigTitle !== undefined) {
      if (el.dataset.i18nOrigTitle === undefined) el.dataset.i18nOrigTitle = ti;
      const origTi = el.dataset.i18nOrigTitle;
      const nextTi = lang === 'en' ? origTi : translatePhrase(origTi, lang);
      if (el.getAttribute('title') !== nextTi) el.setAttribute('title', nextTi);
    }
  }

  function translateDOMSubtree(root, lang) {
    if (!root || _isTranslating) return;
    const activeLang = lang || localStorage.getItem('app_language') || 'en';
    _isTranslating = true;
    try {
      if (_observer) _observer.disconnect();
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
      let node;
      while ((node = walker.nextNode())) {
        _translateTextNode(node, activeLang);
      }
      if (root.querySelectorAll) {
        root.querySelectorAll('input[placeholder], textarea[placeholder], [title]').forEach(el => {
          _translateElementAttrs(el, activeLang);
        });
      }
      if (root.nodeType === 1) _translateElementAttrs(root, activeLang);
    } finally {
      if (_observer && document.body) {
        _observer.observe(document.body, { childList: true, subtree: true, characterData: false });
      }
      _isTranslating = false;
    }
  }

  function _scheduleTranslate() {
    if (_rafScheduled || _isTranslating) return;
    const lang = localStorage.getItem('app_language') || 'en';
    if (lang === 'en') return;
    _rafScheduled = true;
    requestAnimationFrame(() => {
      _rafScheduled = false;
      translateDOMSubtree(document.body, localStorage.getItem('app_language') || 'en');
    });
  }

  function startI18nObserver() {
    if (_observer || !document.body) return;
    _observer = new MutationObserver(() => _scheduleTranslate());
    _observer.observe(document.body, { childList: true, subtree: true, characterData: false });
  }

  // Expose globally so preferences.js, app.js, and billing.js Canvas PNG can call it
  window.i18nTranslate = translatePhrase;
  window.translateDOMSubtree = translateDOMSubtree;
  window.startI18nObserver = startI18nObserver;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      startI18nObserver();
      translateDOMSubtree(document.body, localStorage.getItem('app_language') || 'en');
    });
  } else {
    startI18nObserver();
  }
})();
