package wishlist

import (
	"net/url"
	"strings"
	"unicode"
)

// A thing's category is guessed from its name and link each time a list is read, so a
// thing with no picture can show the category's own little drawing
// (src/wish/CategoryArt.tsx). Nothing is stored, so better word lists here reach every
// thing already on a list.
//
// The categories are Google's product taxonomy
// (https://www.google.com/basepages/producttype/taxonomy.en-US.txt), cut to what people
// give as gifts: its big branches split where a gift list cares (Apparel into clothes,
// shoes, bags and jewelry), with experiences and gift cards, which it doesn't have, added.

// Category is one of the fixed kinds of thing; CategoryOther when nothing matched
type Category string

const (
	CategoryClothing   Category = "clothing"   // Apparel & Accessories > Clothing
	CategoryShoes      Category = "shoes"      // Apparel & Accessories > Shoes
	CategoryBags       Category = "bags"       // Apparel & Accessories > Handbags, Wallets & Cases; Luggage & Bags
	CategoryJewelry    Category = "jewelry"    // Apparel & Accessories > Jewelry (watches too)
	CategoryBeauty     Category = "beauty"     // Health & Beauty > Personal Care
	CategoryTech       Category = "tech"       // Electronics; Cameras & Optics
	CategoryGaming     Category = "gaming"     // Electronics > Video Game Consoles; Software > Video Game Software
	CategoryToys       Category = "toys"       // Toys & Games
	CategoryBooks      Category = "books"      // Media > Books, Magazines
	CategoryMusic      Category = "music"      // Arts & Entertainment > Musical Instruments; Media > Music, Movies
	CategoryHome       Category = "home"       // Home & Garden > Decor, Linens & Bedding, Lighting, Plants; Furniture
	CategoryKitchen    Category = "kitchen"    // Home & Garden > Kitchen & Dining
	CategorySports     Category = "sports"     // Sporting Goods (outdoor recreation, exercise)
	CategoryCrafts     Category = "crafts"     // Arts & Entertainment > Hobbies & Creative Arts; Office Supplies
	CategoryTools      Category = "tools"      // Hardware; Vehicles & Parts
	CategoryBaby       Category = "baby"       // Baby & Toddler
	CategoryPets       Category = "pets"       // Animals & Pet Supplies
	CategoryFood       Category = "food"       // Food, Beverages & Tobacco
	CategoryExperience Category = "experience" // tickets, classes, trips, subscriptions
	CategoryGiftCard   Category = "giftcard"   // gift cards and money
	CategoryOther      Category = "other"
)

// Weights: a word that says what a thing is; a word that says who it's for (a dog's
// sweater is the dog's, not clothes); a brand that only makes one kind of thing (a
// Jellycat dog is a plush toy); and the shop, which only breaks ties. A phrase beats any
// one of its words.
const (
	weightWord   = 2
	weightStrong = 4
	weightBrand  = 6
	weightDomain = 1
)

// categoryWords lists what in a name means each category, singular and lowercase (plurals
// are found by singularizing both sides). A space makes a phrase. A leading "!" makes the
// word strong: it decides the category over the thing's own kind; "!!" is a brand that
// beats even those.
var categoryWords = map[Category][]string{
	CategoryClothing: {
		"shirt", "t-shirt", "tshirt", "tee", "top", "blouse", "tank", "polo", "sweater", "cardigan", "hoodie",
		"sweatshirt", "crewneck", "pullover", "quarter zip", "fleece", "jacket", "coat", "parka", "puffer", "vest",
		"blazer", "suit", "dress", "gown", "skirt", "jumpsuit", "romper", "overall", "pant", "trouser", "jean",
		"denim", "chino", "jogger", "sweatpant", "legging", "short", "sock", "underwear", "boxer", "brief", "bra",
		"bralette", "lingerie", "pajama", "pyjama", "pj", "sleepwear", "nightgown", "robe", "bathrobe", "onesie",
		"swimsuit", "bikini", "swim trunk", "rash guard", "glove", "mitten", "scarf", "beanie", "hat", "cap",
		"baseball cap", "bucket hat", "tie", "bow tie", "belt", "suspender", "apparel", "clothing", "outfit",
		"jersey", "tunic", "kimono", "poncho", "raincoat", "windbreaker", "anorak", "thermal", "base layer",
		"long sleeve", "short sleeve", "henley", "flannel", "turtleneck", "bodysuit", "costume", "earmuff",
		"uniqlo", "lululemon", "patagonia", "carhartt", "levi", "levis", "under armour", "vuori",
		"aritzia", "everlane", "madewell", "j crew", "jcrew", "north face", "columbia", "arcteryx", "skims",
	},
	CategoryShoes: {
		"shoe", "sneaker", "trainer", "boot", "chelsea boot", "sandal", "slipper", "loafer", "heel", "pump",
		"stiletto", "flat", "ballet flat", "mule", "clog", "oxford", "brogue", "moccasin", "flip flop", "slide",
		"cleat", "running shoe", "hiking boot", "rain boot", "snow boot", "footwear", "insole",
		"converse", "vans", "crocs", "birkenstock", "ugg", "allbirds", "hoka", "dr martens", "doc martens",
		"timberland", "new balance", "air jordan", "jordan", "yeezy", "salomon", "on cloud", "brooks", "asics",
		"blundstone", "teva", "chaco", "sperry", "toms", "skechers", "merrell", "air max", "air force 1",
	},
	CategoryBags: {
		"bag", "backpack", "purse", "handbag", "tote", "clutch", "crossbody", "satchel", "duffel", "duffle",
		"weekender", "luggage", "suitcase", "carry on", "carryon", "wallet", "card holder", "cardholder",
		"money clip", "fanny pack", "belt bag", "sling", "messenger bag", "briefcase", "diaper bag", "pouch",
		"makeup bag", "toiletry bag", "dopp kit", "keychain", "key chain", "key ring", "lanyard", "umbrella",
		"sunglass", "sunglasses", "eyeglass", "glasses frame", "ray ban", "rayban", "oakley", "warby parker",
		"herschel", "fjallraven", "kanken", "away luggage", "monos", "samsonite", "longchamp", "coach",
		"kate spade", "michael kors", "louis vuitton", "gucci", "prada", "bellroy", "baggu", "dagne dover",
	},
	CategoryJewelry: {
		"jewelry", "jewellery", "necklace", "pendant", "chain", "locket", "bracelet", "bangle", "cuff",
		"earring", "stud", "hoop", "huggie", "ring", "engagement ring", "anklet", "charm", "brooch",
		"birthstone", "diamond", "pearl", "gold", "sterling", "silver", "watch", "wristwatch", "cufflink",
		"pandora", "tiffany", "mejuri", "kendra scott", "james avery", "gorjana", "cartier", "rolex", "seiko",
		"casio", "timex", "fossil", "citizen", "tissot", "omega", "swarovski", "alex and ani", "monica vinader",
	},
	CategoryBeauty: {
		"makeup", "cosmetic", "lipstick", "lip gloss", "lip balm", "lip oil", "lip liner", "mascara",
		"eyeliner", "eyeshadow", "eye shadow", "palette", "foundation", "concealer", "blush", "bronzer",
		"highlighter", "primer", "setting spray", "powder", "brow", "nail polish", "manicure", "pedicure",
		"skincare", "skin care", "serum", "moisturizer", "cleanser", "toner", "sunscreen", "spf", "retinol",
		"face mask", "sheet mask", "eye cream", "night cream", "lotion", "body butter", "body wash", "shower gel",
		"bath bomb", "bath salt", "soap", "shampoo", "conditioner", "hair mask", "hair oil", "dry shampoo",
		"perfume", "cologne", "fragrance", "eau de parfum", "eau de toilette", "body mist", "deodorant",
		"razor", "shaver", "trimmer", "beard oil", "shaving", "hair dryer", "blow dryer", "straightener",
		"flat iron", "curling iron", "curling wand", "hair brush", "hairbrush", "comb", "scrunchie",
		"hair clip", "claw clip", "headband", "nail", "gua sha", "jade roller", "face roller", "spa",
		"sephora", "ulta", "glossier", "fenty", "rare beauty", "charlotte tilbury", "drunk elephant",
		"the ordinary", "cerave", "la roche posay", "clinique", "estee lauder", "lancome", "dior", "chanel",
		"mac cosmetics", "nars", "urban decay", "too faced", "tarte", "laneige", "summer fridays",
		"sol de janeiro", "olaplex", "dyson airwrap", "airwrap", "kiehls", "aesop", "le labo", "byredo",
		"tatcha", "supergoop", "elf", "nyx", "maybelline", "loreal", "bath and body works", "lush",
	},
	CategoryTech: {
		"electronic", "gadget", "phone", "iphone", "smartphone", "android", "pixel", "galaxy", "phone case",
		"case for iphone", "screen protector", "charger", "charging", "cable", "usb", "power bank", "battery",
		"adapter", "laptop", "macbook", "chromebook", "computer", "pc", "desktop", "monitor", "keyboard",
		"mechanical keyboard", "mouse", "mouse pad", "webcam", "microphone", "mic", "tablet", "ipad", "kindle",
		"e reader", "ereader", "headphone", "earbud", "earphone", "airpod", "airpods", "headset", "speaker",
		"bluetooth", "wireless", "soundbar", "smart speaker", "echo", "alexa", "google home", "nest", "tv",
		"television", "projector", "streaming stick", "roku", "fire stick", "apple tv", "chromecast", "camera",
		"instax", "instax film", "camera film", "35mm film", "polaroid", "gopro", "lens", "tripod", "drone", "smartwatch", "smart watch", "apple watch",
		"fitbit", "garmin", "oura", "smart ring", "tracker", "airtag", "smart home", "smart plug",
		"smart bulb", "ring light", "led strip", "doorbell", "router", "hard drive", "ssd", "sd card",
		"memory card", "flash drive", "printer", "3d printer", "calculator", "walkie talkie", "radio",
		"apple", "samsung", "sony", "bose", "beats", "sonos", "jbl", "anker", "logitech", "razer",
		"skullcandy", "sennheiser", "marshall", "ultimate ears", "dji", "canon", "nikon", "fujifilm",
		"meta quest", "oculus", "vr headset", "e ink", "remarkable", "tile tracker", "magsafe",
	},
	CategoryGaming: {
		"video game", "videogame", "game console", "console", "controller", "gamepad", "joystick",
		"nintendo", "switch", "switch 2", "playstation", "ps5", "ps4", "xbox", "steam deck", "gaming",
		"gamer", "game pass", "amiibo", "zelda", "mario", "pokemon", "minecraft", "fortnite", "call of duty",
		"elden ring", "animal crossing", "smash bro", "fifa", "ea sport", "madden", "nba 2k", "gaming chair",
		"gaming headset", "gaming mouse", "gaming keyboard", "game boy", "gameboy", "retro console", "arcade",
		"rog ally", "psn", "nintendo eshop", "dualsense", "joy con", "joycon",
	},
	CategoryToys: {
		"toy", "lego", "duplo", "building set", "building block", "block", "magna tile", "magnatile",
		"doll", "barbie", "dollhouse", "action figure", "figure", "figurine", "funko", "funko pop",
		"plush", "plushie", "stuffed animal", "stuffie", "teddy", "!!squishmallow", "!!jellycat", "puzzle",
		"jigsaw", "board game", "card game", "game", "boardgame", "catan", "monopoly", "uno", "chess",
		"checkers", "dice", "tabletop", "dungeons and dragons", "d&d", "rubik", "rubiks", "fidget", "slime",
		"play doh", "playdoh", "kinetic sand", "nerf", "hot wheels", "matchbox", "rc car", "remote control car",
		"train set", "playset", "play kitchen", "dress up", "kite", "yo yo", "yoyo", "bubble", "water gun",
		"tonie", "toniebox", "yoto", "melissa and doug", "fisher price", "hasbro", "mattel", "playmobil",
		"lol surprise", "baby yoda", "grogu", "elf on the shelf", "bluey", "paw patrol", "hatchimal", "beyblade", "trading card", "tcg", "booster",
		"booster box", "card sleeve", "magic the gathering", "mtg", "yugioh", "model kit", "gundam",
	},
	CategoryBooks: {
		"book", "novel", "paperback", "hardcover", "hardback", "boxed set", "box set", "cookbook",
		"coffee table book", "picture book", "board book", "graphic novel", "comic", "manga", "memoir",
		"biography", "autobiography", "poetry", "anthology", "audiobook", "magazine",
		"journal prompt", "guide book", "guidebook", "atlas", "encyclopedia", "dictionary", "bible",
		"harry potter", "lord of the ring", "fourth wing", "acotar", "colleen hoover", "stephen king",
		"brandon sanderson", "bookshop", "barnes", "book of the month", "bookmark", "book light",
		"bookend", "kindle unlimited", "signed copy", "first edition",
	},
	CategoryMusic: {
		"guitar", "acoustic guitar", "electric guitar", "bass guitar", "ukulele", "uke", "piano", "keyboard piano",
		"digital piano", "violin", "cello", "viola", "drum", "drum kit", "drumstick", "cymbal", "trumpet",
		"saxophone", "sax", "flute", "clarinet", "harmonica", "banjo", "mandolin", "kalimba", "tambourine",
		"pick", "guitar pick", "capo", "guitar strap", "string", "amp", "amplifier", "effects pedal", "pedal",
		"tuner", "metronome", "midi", "synth", "synthesizer", "dj", "turntable", "record player", "vinyl",
		"record", "lp", "album", "cd", "dvd", "blu ray", "bluray", "4k uhd", "criterion", "soundtrack",
		"sheet music", "songbook", "fender", "gibson", "yamaha", "taylor", "martin", "ibanez", "roland",
		"korg", "audio technica", "crosley", "music", "musical", "instrument", "movie",
	},
	CategoryHome: {
		"home", "decor", "home decor", "candle", "candle holder", "diffuser", "essential oil", "incense",
		"vase", "plant", "planter", "pot", "succulent", "flower", "bouquet", "dried flower", "wreath",
		"frame", "picture frame", "photo frame", "print", "art print", "poster", "wall art", "canvas print",
		"painting", "tapestry", "mirror", "clock", "lamp", "table lamp", "floor lamp", "light", "lighting",
		"string light", "fairy light", "lantern", "throw", "blanket", "throw blanket", "weighted blanket",
		"quilt", "comforter", "duvet", "duvet cover", "sheet", "sheet set", "pillow", "pillowcase",
		"throw pillow", "cushion", "bedding", "mattress", "mattress topper", "towel", "bath towel",
		"bath mat", "rug", "doormat", "curtain", "furniture", "chair", "armchair", "sofa", "couch", "ottoman",
		"pouf", "bean bag", "beanbag", "table", "side table", "coffee table", "nightstand", "desk",
		"bookshelf", "bookcase", "shelf", "storage", "basket", "organizer", "hook", "hanger", "bed",
		"headboard", "dresser", "humidifier", "air purifier", "fan", "heater", "vacuum", "robot vacuum",
		"roomba", "dyson", "cleaning", "laundry", "iron", "steamer", "ornament", "christmas tree",
		"stocking", "garden", "gardening", "bird feeder", "wind chime", "hammock", "patio", "outdoor furniture",
		"fire pit", "grill", "bbq", "barbecue", "pizza oven", "ooni", "solo stove", "wall decor",
		"brooklinen", "parachute", "ikea", "pottery barn", "west elm", "anthropologie home", "boll and branch",
		"barefoot dreams", "snowe", "cozy", "sherpa",
	},
	CategoryKitchen: {
		"kitchen", "cookware", "pan", "frying pan", "skillet", "cast iron", "dutch oven", "le creuset",
		"staub", "pot set", "saucepan", "wok", "baking", "bakeware", "baking sheet", "sheet pan", "muffin tin",
		"cake pan", "mixing bowl", "stand mixer", "kitchenaid", "mixer", "blender", "vitamix", "ninja",
		"food processor", "air fryer", "instant pot", "pressure cooker", "slow cooker", "crock pot",
		"rice cooker", "toaster", "toaster oven", "microwave", "waffle maker", "coffee", "coffee maker",
		"espresso", "espresso machine", "nespresso", "keurig", "french press", "pour over", "chemex",
		"aeropress", "grinder", "coffee grinder", "burr grinder", "kettle", "electric kettle", "milk frother",
		"frother", "tea", "teapot", "tea set", "mug", "cup", "travel mug", "tumbler", "water bottle",
		"stanley", "yeti", "hydro flask", "hydroflask", "owala", "contigo", "thermos", "glass", "wine glass",
		"glassware", "pint glass", "coupe", "decanter", "carafe", "pitcher", "plate", "bowl", "dinnerware",
		"dish", "dish set", "flatware", "silverware", "cutlery", "utensil", "knife", "chef knife",
		"knife set", "cutting board", "charcuterie", "charcuterie board", "serving board", "platter",
		"apron", "oven mitt", "pot holder", "dish towel", "tea towel", "spatula", "whisk", "tongs", "ladle",
		"measuring cup", "scale", "kitchen scale", "thermometer", "meat thermometer", "spice", "spice rack",
		"salt and pepper", "pepper mill", "salt cellar", "storage container", "tupperware", "lunch box",
		"bento", "ice cream maker", "pasta maker", "soda stream", "sodastream", "cocktail", "cocktail set",
		"shaker", "bar set", "bar cart", "wine opener", "corkscrew", "ice tray", "ice mold", "whiskey stone",
		"food52", "williams sonoma", "sur la table", "crate and barrel", "great jones", "caraway",
		"our place", "always pan", "hexclad", "made in", "all clad", "zwilling", "wusthof", "cuisinart",
		"breville", "smeg", "oxo", "pyrex", "emile henry",
	},
	CategorySports: {
		"sport", "sports", "fitness", "workout", "exercise", "gym", "yoga", "yoga mat", "pilates",
		"dumbbell", "kettlebell", "weight", "resistance band", "jump rope", "foam roller", "massage gun",
		"theragun", "hypervolt", "treadmill", "peloton", "bike", "bicycle", "cycling", "helmet", "skateboard",
		"longboard", "scooter", "roller skate", "rollerblade", "ice skate", "ski", "skis", "snowboard",
		"goggle", "sled", "surfboard", "wetsuit", "paddle board", "paddleboard", "kayak", "golf", "golf ball", "golf driver", "golf iron", "golf bag",
		"golf club", "putter", "tennis", "tennis racket", "racket", "racquet", "pickleball", "paddle",
		"basketball", "football", "soccer", "soccer ball", "baseball", "baseball glove", "softball", "bat",
		"hockey", "hockey stick", "lacrosse", "volleyball", "frisbee", "disc golf", "cornhole", "spikeball",
		"boxing", "boxing glove", "punching bag", "climbing", "chalk bag", "harness", "carabiner", "camping",
		"camp", "tent", "sleeping bag", "sleeping pad", "backpacking", "hiking", "trekking pole", "headlamp",
		"camp stove", "cooler", "hammock tent", "fishing", "fishing rod", "fishing pole", "reel", "tackle",
		"lure", "hunting", "binocular", "running", "marathon", "trail", "swim", "swimming", "swim goggle",
		"outdoor", "rei", "yeti cooler", "hydration pack", "camelbak", "osprey", "black diamond", "rogue fitness",
		"bowflex", "callaway", "titleist", "taylormade", "wilson", "spalding", "rawlings", "burton",
	},
	CategoryCrafts: {
		"craft", "crafting", "art supply", "art supplies", "paint", "watercolor", "acrylic", "gouache",
		"oil paint", "paintbrush", "paint brush", "easel", "sketchbook", "sketch book", "drawing", "pencil",
		"colored pencil", "marker", "copic", "pen", "fountain pen", "ink", "calligraphy", "notebook",
		"journal", "planner", "diary", "stationery", "notepad", "sticker", "washi", "washi tape", "stamp",
		"scrapbook", "scrapbooking", "yarn", "knitting", "knitting needle", "crochet", "crochet hook",
		"embroidery", "cross stitch", "needlepoint", "sewing", "sewing machine", "fabric", "quilting",
		"pottery", "clay", "polymer clay", "pottery wheel", "kiln", "glaze", "beading", "bead",
		"jewelry making", "resin", "candle making", "soap making", "cricut", "vinyl cutter", "heat press",
		"glue gun", "hot glue", "diy kit", "craft kit", "paint by number", "diamond painting", "origami",
		"lego art", "model paint", "airbrush", "wood burning", "pyrography", "calligraphy set", "leuchtturm",
		"moleskine", "hobonichi", "midori", "traveler notebook", "lamy", "pilot", "micron", "posca",
		"prismacolor", "winsor newton", "michaels", "joann", "hobby lobby", "desk organizer", "office",
	},
	CategoryTools: {
		"tool", "tool set", "toolbox", "tool box", "tool kit", "drill", "impact driver", "driver",
		"screwdriver", "wrench", "socket set", "ratchet", "hammer", "saw", "circular saw", "miter saw",
		"jigsaw saw", "sander", "router table", "multitool", "multi tool", "leatherman", "pocket knife",
		"pliers", "level", "tape measure", "stud finder", "workbench", "clamp", "vise", "chisel",
		"woodworking", "welding", "soldering", "soldering iron", "air compressor", "pressure washer",
		"leaf blower", "lawn mower", "mower", "chainsaw", "hedge trimmer", "weed eater", "string trimmer",
		"snow blower", "generator", "ladder", "flashlight", "work light", "car", "auto", "car wash",
		"car vacuum", "dash cam", "dashcam", "jump starter", "tire inflator", "car seat cover",
		"floor mat", "detailing", "garage", "dewalt", "milwaukee", "makita", "ryobi", "bosch", "craftsman",
		"festool", "klein", "knipex", "home depot", "lowes", "harbor freight",
	},
	CategoryBaby: {
		"!baby", "!infant", "!newborn", "!toddler", "!nursery", "stroller", "car seat", "carseat",
		"high chair", "highchair", "crib", "bassinet", "playpen", "pack n play", "baby monitor",
		"baby carrier", "carrier", "swaddle", "sleep sack", "burp cloth", "bib", "pacifier", "binky",
		"teether", "teething", "bottle warmer", "baby bottle", "breast pump", "nursing", "diaper",
		"wipe", "wipes warmer", "changing pad", "changing table", "bouncer", "rocker", "baby swing",
		"play mat", "playmat", "activity gym", "sippy cup", "snack cup", "bath seat", "baby bath",
		"lovey", "!maternity", "!pregnancy", "hatch rest", "snoo", "uppababy", "nuna", "doona",
		"graco", "chicco", "ergobaby", "solly", "lovevery", "kyte", "little sleepies", "aden anais",
		"skip hop", "frida", "owlet", "dockatot", "boppy",
	},
	CategoryPets: {
		"!dog", "!puppy", "!cat", "!kitten", "!pet", "!doggy", "!kitty", "!pup", "!feline", "!canine",
		"!fish tank", "!aquarium", "!hamster", "!guinea pig", "!rabbit", "!bunny", "!bird cage", "!reptile",
		"!horse", "leash", "collar", "harness for dog", "dog bed", "cat bed", "litter", "litter box",
		"cat tree", "scratching post", "kibble", "chew toy", "kong", "squeaky",
		"bark box", "barkbox", "chewy", "petco", "petsmart", "furbo", "fi collar",
	},
	CategoryFood: {
		"food", "snack", "candy", "chocolate", "truffle", "sweets", "cookie", "cookies", "baked good",
		"cake", "cupcake", "brownie", "pie", "macaron", "fudge", "toffee", "caramel", "gummy", "gummies",
		"popcorn", "jerky", "nut", "almond", "pistachio", "cheese", "charcuterie box", "salami", "meat",
		"steak", "omaha steak", "seafood", "lobster", "caviar", "hot sauce", "sauce", "honey", "maple syrup",
		"jam", "olive oil", "vinegar", "seasoning", "spice blend", "rub", "coffee bean", "whole bean",
		"ground coffee", "loose leaf", "matcha", "cocoa", "hot chocolate", "wine", "red wine",
		"white wine", "champagne", "prosecco", "beer", "craft beer", "whiskey", "whisky", "bourbon",
		"scotch", "tequila", "mezcal", "vodka", "gin", "rum", "liqueur", "sake", "cider", "kombucha",
		"soda", "sparkling water", "gift basket", "snack box", "subscription box", "meal kit", "goldbelly",
		"harry and david", "godiva", "lindt", "ghirardelli", "sees candies", "see candy", "milk bar",
		"levain", "crumbl", "trader joe", "costco food", "olipop", "poppi", "liquid death",
	},
	CategoryExperience: {
		"experience", "ticket", "concert", "show", "concert ticket", "game ticket", "season ticket",
		"theater", "theatre", "broadway", "musical ticket", "museum", "museum membership", "zoo",
		"aquarium membership", "membership", "pass", "annual pass", "season pass", "ski pass", "ikon pass",
		"epic pass", "national park pass", "park pass", "disney", "disneyland", "disney world",
		"universal studio", "trip", "vacation", "getaway", "flight", "hotel", "airbnb", "cruise", "travel",
		"weekend away", "date night", "dinner", "dinner out", "restaurant", "brunch", "reservation",
		"tasting", "wine tasting", "class", "lesson", "course", "workshop", "cooking class",
		"pottery class", "painting class", "dance class", "music lesson", "guitar lesson", "piano lesson",
		"golf lesson", "swim lesson", "surf lesson", "tutoring", "coaching", "massage", "facial",
		"spa day", "manicure appointment", "haircut", "photoshoot", "photo session", "escape room",
		"axe throwing", "go kart", "skydiving", "hot air balloon", "helicopter tour", "tour", "festival",
		"subscription", "membership to", "streaming", "netflix", "spotify", "spotify premium", "hulu",
		"disney plus", "disney+", "hbo", "max subscription", "youtube premium", "audible", "masterclass",
		"duolingo", "headspace", "calm", "patreon", "classpass", "time together", "quality time",
		"day out", "adventure", "camp registration", "summer camp",
	},
	CategoryGiftCard: {
		"!gift card", "!giftcard", "!gift certificate", "!e gift card", "!egift", "!voucher",
		"!store credit", "!cash", "!money", "!venmo", "!paypal", "!zelle", "!cash app", "!check",
		"!fund", "!donation", "!donate", "!charity", "!college fund", "!savings", "!529",
		"!honeymoon fund", "!gift money", "!visa gift card", "!amazon gift card",
	},
}

// categoryDomains is shops that mostly sell one kind of thing (src/wish/stores.ts names
// them for display). The big ones that sell everything aren't here: a link to Amazon says
// nothing about what it's for.
var categoryDomains = map[string]Category{
	"nike.com": CategoryShoes, "adidas.com": CategoryShoes, "newbalance.com": CategoryShoes,
	"hoka.com": CategoryShoes, "zappos.com": CategoryShoes, "allbirds.com": CategoryShoes,
	"converse.com": CategoryShoes, "vans.com": CategoryShoes, "crocs.com": CategoryShoes,
	"birkenstock.com": CategoryShoes, "ugg.com": CategoryShoes, "drmartens.com": CategoryShoes,
	"footlocker.com": CategoryShoes, "dsw.com": CategoryShoes, "on.com": CategoryShoes,

	"lululemon.com": CategoryClothing, "gap.com": CategoryClothing, "oldnavy.com": CategoryClothing,
	"bananarepublic.com": CategoryClothing, "jcrew.com": CategoryClothing, "madewell.com": CategoryClothing,
	"urbanoutfitters.com": CategoryClothing, "freepeople.com": CategoryClothing,
	"abercrombie.com": CategoryClothing, "ae.com": CategoryClothing, "everlane.com": CategoryClothing,
	"uniqlo.com": CategoryClothing, "zara.com": CategoryClothing, "hm.com": CategoryClothing,
	"asos.com": CategoryClothing, "shein.com": CategoryClothing, "aritzia.com": CategoryClothing,
	"patagonia.com": CategoryClothing, "thenorthface.com": CategoryClothing, "carhartt.com": CategoryClothing,
	"levi.com": CategoryClothing, "skims.com": CategoryClothing, "vuoriclothing.com": CategoryClothing,
	"nordstrom.com": CategoryClothing, "nordstromrack.com": CategoryClothing,

	"mejuri.com": CategoryJewelry, "pandora.net": CategoryJewelry, "tiffany.com": CategoryJewelry,
	"kendrascott.com": CategoryJewelry, "jamesavery.com": CategoryJewelry, "gorjana.com": CategoryJewelry,
	"kay.com": CategoryJewelry, "zales.com": CategoryJewelry, "anarakhan.com": CategoryJewelry,

	"away.com": CategoryBags, "awaytravel.com": CategoryBags, "herschel.com": CategoryBags,
	"baggu.com": CategoryBags, "bellroy.com": CategoryBags, "coach.com": CategoryBags,
	"katespade.com": CategoryBags, "warbyparker.com": CategoryBags, "ray-ban.com": CategoryBags,

	"sephora.com": CategoryBeauty, "ulta.com": CategoryBeauty, "glossier.com": CategoryBeauty,
	"fentybeauty.com": CategoryBeauty, "rarebeauty.com": CategoryBeauty, "lush.com": CategoryBeauty,
	"bathandbodyworks.com": CategoryBeauty, "charlottetilbury.com": CategoryBeauty,
	"aesop.com": CategoryBeauty, "lelabofragrances.com": CategoryBeauty,

	"bestbuy.com": CategoryTech, "apple.com": CategoryTech, "store.google.com": CategoryTech,
	"samsung.com": CategoryTech, "bhphotovideo.com": CategoryTech, "newegg.com": CategoryTech,
	"bose.com": CategoryTech, "sonos.com": CategoryTech, "microcenter.com": CategoryTech,
	"anker.com": CategoryTech, "logitech.com": CategoryTech, "dji.com": CategoryTech,

	"gamestop.com": CategoryGaming, "nintendo.com": CategoryGaming, "playstation.com": CategoryGaming,
	"xbox.com": CategoryGaming, "store.steampowered.com": CategoryGaming, "steampowered.com": CategoryGaming,

	"lego.com": CategoryToys, "fatbraintoys.com": CategoryToys, "melissaanddoug.com": CategoryToys,
	"jellycat.com": CategoryToys, "funko.com": CategoryToys, "mattel.com": CategoryToys,
	"hasbro.com": CategoryToys, "lovevery.com": CategoryBaby, "tcgplayer.com": CategoryToys,

	"barnesandnoble.com": CategoryBooks, "bookshop.org": CategoryBooks, "thriftbooks.com": CategoryBooks,
	"powells.com": CategoryBooks, "audible.com": CategoryBooks, "bookofthemonth.com": CategoryBooks,

	"sweetwater.com": CategoryMusic, "guitarcenter.com": CategoryMusic, "fender.com": CategoryMusic,
	"vinylmeplease.com": CategoryMusic, "criterion.com": CategoryMusic, "roughtrade.com": CategoryMusic,

	"homedepot.com": CategoryTools, "lowes.com": CategoryTools, "harborfreight.com": CategoryTools,
	"acehardware.com": CategoryTools, "autozone.com": CategoryTools,

	"ikea.com": CategoryHome, "wayfair.com": CategoryHome, "potterybarn.com": CategoryHome,
	"westelm.com": CategoryHome, "brooklinen.com": CategoryHome, "parachutehome.com": CategoryHome,
	"crateandbarrel.com": CategoryHome, "cb2.com": CategoryHome, "article.com": CategoryHome,
	"anthropologie.com": CategoryHome, "bloomscape.com": CategoryHome, "thesill.com": CategoryHome,
	"urbanstems.com": CategoryHome, "1800flowers.com": CategoryHome,

	"williams-sonoma.com": CategoryKitchen, "surlatable.com": CategoryKitchen, "food52.com": CategoryKitchen,
	"lecreuset.com": CategoryKitchen, "kitchenaid.com": CategoryKitchen, "carawayhome.com": CategoryKitchen,
	"fromourplace.com": CategoryKitchen, "greatjonesgoods.com": CategoryKitchen, "madeincookware.com": CategoryKitchen,
	"yeti.com": CategoryKitchen, "stanley1913.com": CategoryKitchen, "owalalife.com": CategoryKitchen,
	"hydroflask.com": CategoryKitchen, "nespresso.com": CategoryKitchen, "breville.com": CategoryKitchen,

	"rei.com": CategorySports, "dickssportinggoods.com": CategorySports, "backcountry.com": CategorySports,
	"moosejaw.com": CategorySports, "llbean.com": CategorySports, "onepeloton.com": CategorySports,
	"roguefitness.com": CategorySports, "therabody.com": CategorySports, "golfgalaxy.com": CategorySports,
	"basspro.com": CategorySports, "cabelas.com": CategorySports,

	"michaels.com": CategoryCrafts, "hobbylobby.com": CategoryCrafts, "joann.com": CategoryCrafts,
	"cricut.com": CategoryCrafts, "blickart.com": CategoryCrafts, "dickblick.com": CategoryCrafts,
	"jetpens.com": CategoryCrafts, "gouletpens.com": CategoryCrafts, "weareknitters.com": CategoryCrafts,

	"buybuybaby.com": CategoryBaby, "uppababy.com": CategoryBaby, "nunababy.com": CategoryBaby,
	"hatch.co": CategoryBaby, "happiestbaby.com": CategoryBaby, "carters.com": CategoryBaby,

	"chewy.com": CategoryPets, "petco.com": CategoryPets, "petsmart.com": CategoryPets,
	"barkbox.com": CategoryPets, "wildone.com": CategoryPets,

	"goldbelly.com": CategoryFood, "harryanddavid.com": CategoryFood, "godiva.com": CategoryFood,
	"lindt.com": CategoryFood, "drizly.com": CategoryFood, "wine.com": CategoryFood,
	"totalwine.com": CategoryFood, "milkbarstore.com": CategoryFood, "omahasteaks.com": CategoryFood,

	"ticketmaster.com": CategoryExperience, "livenation.com": CategoryExperience, "stubhub.com": CategoryExperience,
	"seatgeek.com": CategoryExperience, "axs.com": CategoryExperience, "eventbrite.com": CategoryExperience,
	"airbnb.com": CategoryExperience, "vrbo.com": CategoryExperience, "expedia.com": CategoryExperience,
	"booking.com": CategoryExperience, "opentable.com": CategoryExperience, "resy.com": CategoryExperience,
	"cozymeal.com": CategoryExperience, "masterclass.com": CategoryExperience, "classpass.com": CategoryExperience,
	"disneyland.disney.go.com": CategoryExperience, "disneyworld.disney.go.com": CategoryExperience,
	"tockhq.com": CategoryExperience, "exploretock.com": CategoryExperience, "viator.com": CategoryExperience,

	"giftcards.com": CategoryGiftCard, "venmo.com": CategoryGiftCard, "paypal.me": CategoryGiftCard,
	"paypal.com": CategoryGiftCard, "gofundme.com": CategoryGiftCard, "cash.app": CategoryGiftCard,
}

// A rule is one entry of categoryWords: the words of it, singularized
type categoryRule struct {
	category Category
	words    []string
	weight   int
}

// categoryIndex is the rules by their first word
var categoryIndex = func() map[string][]categoryRule {
	index := map[string][]categoryRule{}
	for category, entries := range categoryWords {
		for _, entry := range entries {
			weight := weightWord
			switch {
			case strings.HasPrefix(entry, "!!"):
				entry, weight = entry[2:], weightBrand
			case strings.HasPrefix(entry, "!"):
				entry, weight = entry[1:], weightStrong
			}
			words := categoryTokens(entry)
			if len(words) == 0 {
				continue
			}
			// A phrase beats any one word in it: "apple watch" is tech, not jewelry
			if len(words) > 1 {
				weight += weightWord*(len(words)-1) + 1
			}
			index[words[0]] = append(index[words[0]], categoryRule{category, words, weight})
		}
	}
	return index
}()

// categoryTokens splits text into lowercase words, each singularized: "Wool Socks, 3-pack"
// → wool sock 3 pack. "&" is kept as "and"; apostrophes go ("men's" → men).
func categoryTokens(text string) []string {
	text = strings.ToLower(strings.ReplaceAll(text, "&", " and "))
	text = strings.NewReplacer("'s ", " ", "’s ", " ", "'", "", "’", "").Replace(text + " ")
	words := strings.FieldsFunc(text, func(r rune) bool { return !unicode.IsLetter(r) && !unicode.IsDigit(r) && r != '+' })
	for i, w := range words {
		words[i] = singular(w)
	}
	return words
}

// singular is a word with a plain English plural's ending taken off: socks → sock,
// boxes → box, puppies → puppy. Both the names and the word lists go through it, so it
// only has to be the same each time, not right.
func singular(w string) string {
	switch {
	case len(w) <= 3:
		return w
	case strings.HasSuffix(w, "ies"):
		return w[:len(w)-3] + "y"
	case strings.HasSuffix(w, "sses"), strings.HasSuffix(w, "xes"), strings.HasSuffix(w, "ches"), strings.HasSuffix(w, "shes"):
		return w[:len(w)-2]
	case strings.HasSuffix(w, "ss"), strings.HasSuffix(w, "us"), strings.HasSuffix(w, "is"):
		return w
	case strings.HasSuffix(w, "s"):
		return w[:len(w)-1]
	}
	return w
}

// categoryOfWords is the best category for words, or "": the one whose rules matched
// scoring most, ties going to the one matched last (in "lego book", what it is comes at
// the end). extra adds to a category's score without matching on its own.
func categoryOfWords(words []string, extra Category) Category {
	score := map[Category]int{}
	last := map[Category]int{}
	for i, w := range words {
		for _, rule := range categoryIndex[w] {
			if i+len(rule.words) > len(words) {
				continue
			}
			match := true
			for j, rw := range rule.words[1:] {
				if words[i+1+j] != rw {
					match = false
					break
				}
			}
			if match {
				score[rule.category] += rule.weight
				last[rule.category] = i + len(rule.words)
			}
		}
	}
	if len(score) == 0 {
		return ""
	}
	if extra != "" {
		score[extra] += weightDomain
	}
	var best Category
	for c, s := range score {
		if best == "" || s > score[best] || (s == score[best] && (last[c] > last[best] || (last[c] == last[best] && c < best))) {
			best = c
		}
	}
	return best
}

// domainCategory is the category of the shop at host, or ""
func domainCategory(host string) Category {
	for host != "" {
		if c, ok := categoryDomains[host]; ok {
			return c
		}
		dot := strings.IndexByte(host, '.')
		if dot < 0 || !strings.Contains(host[dot+1:], ".") {
			return ""
		}
		host = host[dot+1:]
	}
	return ""
}

// CategoryOf guesses what kind of thing a thing is: from its name first (the shop's kind
// breaking a tie), then the words in its link (shops put the product's name in the path:
// etsy.com/listing/1/handmade-ceramic-mug), then the shop's kind; CategoryOther when
// none of them say.
func CategoryOf(name, link string) Category {
	var host, path string
	if link = strings.TrimSpace(link); link != "" {
		if !strings.Contains(link, "://") {
			link = "https://" + link
		}
		if u, err := url.Parse(link); err == nil {
			host = strings.TrimPrefix(strings.ToLower(u.Hostname()), "www.")
			path = u.Path
		}
	}
	shop := domainCategory(host)
	if c := categoryOfWords(categoryTokens(name), shop); c != "" {
		return c
	}
	if c := categoryOfWords(categoryTokens(path), shop); c != "" {
		return c
	}
	if shop != "" {
		return shop
	}
	return CategoryOther
}
