// Which shop a thing's link is at: the well-known ones by name, the rest by their
// domain, so a list can be grouped and filtered by where things come from.

export type Store = {
  /** What it's grouped on: the known shop's id, or the link's domain */
  key: string;
  /** "Best Buy", or "shopname.com" for one we don't know */
  name: string;
  /** The domain its icon comes from */
  domain: string;
};

/** The group for things with no link */
const NO_STORE: Store = { key: '', name: 'no link', domain: '' };

type Known = {
  name: string;
  /** Its domains, the first one its home; a subdomain of any counts */
  domains: Array<string>;
  /** Any country's site counts too: amazon.co.uk, ebay.de */
  anyTLD?: boolean;
};

const KNOWN: Array<Known> = [
  {
    name: 'Amazon',
    domains: ['amazon.com', 'amzn.to', 'amzn.com', 'a.co', 'amzn.eu'],
    anyTLD: true,
  },
  { name: 'Target', domains: ['target.com', 'tgt.gifts'] },
  { name: 'Walmart', domains: ['walmart.com'], anyTLD: true },
  { name: 'Best Buy', domains: ['bestbuy.com', 'bby.me'] },
  { name: 'Etsy', domains: ['etsy.com', 'etsy.me'] },
  { name: 'eBay', domains: ['ebay.com', 'ebay.us'], anyTLD: true },
  { name: 'Apple', domains: ['apple.com', 'apps.apple.com'] },
  { name: 'Costco', domains: ['costco.com'] },
  { name: "Sam's Club", domains: ['samsclub.com'] },
  { name: 'The Home Depot', domains: ['homedepot.com'] },
  { name: "Lowe's", domains: ['lowes.com'] },
  { name: 'IKEA', domains: ['ikea.com'] },
  { name: 'Wayfair', domains: ['wayfair.com'] },
  { name: 'Crate & Barrel', domains: ['crateandbarrel.com'] },
  { name: 'Williams Sonoma', domains: ['williams-sonoma.com'] },
  {
    name: 'Pottery Barn',
    domains: ['potterybarn.com', 'potterybarnkids.com', 'pbteen.com'],
  },
  { name: 'West Elm', domains: ['westelm.com'] },
  { name: 'Sur La Table', domains: ['surlatable.com'] },
  { name: 'Nordstrom', domains: ['nordstrom.com', 'nordstromrack.com'] },
  { name: "Macy's", domains: ['macys.com'] },
  { name: "Kohl's", domains: ['kohls.com'] },
  { name: "Bloomingdale's", domains: ['bloomingdales.com'] },
  { name: 'Saks', domains: ['saksfifthavenue.com', 'saksoff5th.com'] },
  { name: 'Neiman Marcus', domains: ['neimanmarcus.com'] },
  { name: 'Zappos', domains: ['zappos.com'] },
  { name: 'REI', domains: ['rei.com'] },
  { name: 'Patagonia', domains: ['patagonia.com'] },
  { name: 'The North Face', domains: ['thenorthface.com'] },
  { name: 'L.L.Bean', domains: ['llbean.com'] },
  { name: "Dick's", domains: ['dickssportinggoods.com'] },
  { name: 'Nike', domains: ['nike.com'] },
  { name: 'Adidas', domains: ['adidas.com'] },
  { name: 'New Balance', domains: ['newbalance.com'] },
  { name: 'Hoka', domains: ['hoka.com'] },
  { name: 'Lululemon', domains: ['lululemon.com', 'shop.lululemon.com'] },
  { name: 'Gap', domains: ['gap.com'] },
  { name: 'Old Navy', domains: ['oldnavy.com', 'oldnavy.gap.com'] },
  {
    name: 'Banana Republic',
    domains: ['bananarepublic.com', 'bananarepublic.gap.com'],
  },
  { name: 'J.Crew', domains: ['jcrew.com'] },
  { name: 'Madewell', domains: ['madewell.com'] },
  { name: 'Anthropologie', domains: ['anthropologie.com'] },
  { name: 'Urban Outfitters', domains: ['urbanoutfitters.com'] },
  { name: 'Free People', domains: ['freepeople.com'] },
  { name: 'Abercrombie', domains: ['abercrombie.com'] },
  { name: 'American Eagle', domains: ['ae.com'] },
  { name: 'Everlane', domains: ['everlane.com'] },
  { name: 'Uniqlo', domains: ['uniqlo.com'] },
  { name: 'Zara', domains: ['zara.com'] },
  { name: 'H&M', domains: ['hm.com'] },
  { name: 'ASOS', domains: ['asos.com'] },
  { name: 'Sephora', domains: ['sephora.com'] },
  { name: 'Ulta', domains: ['ulta.com'] },
  { name: 'LEGO', domains: ['lego.com'] },
  { name: 'Barnes & Noble', domains: ['barnesandnoble.com'] },
  { name: 'Bookshop', domains: ['bookshop.org'] },
  { name: 'Uncommon Goods', domains: ['uncommongoods.com'] },
  { name: 'Chewy', domains: ['chewy.com'] },
  { name: 'GameStop', domains: ['gamestop.com'] },
  { name: 'Nintendo', domains: ['nintendo.com'] },
  { name: 'PlayStation', domains: ['playstation.com'] },
  { name: 'Xbox', domains: ['xbox.com'] },
  { name: 'Steam', domains: ['store.steampowered.com', 'steampowered.com'] },
  { name: 'Google Store', domains: ['store.google.com'] },
  { name: 'Samsung', domains: ['samsung.com'] },
  { name: 'Dyson', domains: ['dyson.com'] },
  { name: 'Michaels', domains: ['michaels.com'] },
  { name: 'Hobby Lobby', domains: ['hobbylobby.com'] },
  { name: 'Joann', domains: ['joann.com'] },
  { name: 'Yeti', domains: ['yeti.com'] },
  { name: 'Stanley', domains: ['stanley1913.com'] },
  { name: 'Brooklinen', domains: ['brooklinen.com'] },
  { name: 'Food52', domains: ['food52.com'] },
  { name: 'AliExpress', domains: ['aliexpress.com', 'aliexpress.us'] },
  { name: 'Temu', domains: ['temu.com'] },
  { name: 'Shein', domains: ['shein.com'] },
];

const hostOf = (url: string) => {
  try {
    return new URL(url.includes('://') ? url : `https://${url}`).hostname
      .toLowerCase()
      .replace(/^www\./, '');
  } catch {
    return '';
  }
};

/** Whether host is domain or one of its subdomains */
const under = (host: string, domain: string) =>
  host === domain || host.endsWith(`.${domain}`);

/** The part of a host that names the site: shop.example.co.uk → example.co.uk */
const siteOf = (host: string) => {
  const parts = host.split('.');
  // Country domains with a second level: co.uk, com.au
  const keep =
    parts.length > 2 &&
    /^(co|com|org|net|ac|gov)$/.test(parts[parts.length - 2]) &&
    parts[parts.length - 1].length === 2
      ? 3
      : 2;
  return parts.slice(-keep).join('.');
};

const known = (host: string) =>
  KNOWN.find(
    (k) =>
      k.domains.some((d) => under(host, d)) ||
      (k.anyTLD && siteOf(host).split('.')[0] === k.domains[0].split('.')[0]),
  );

const cache = new Map<string, Store>();

/** The shop a link is at */
export const storeOf = (url: string): Store => {
  const host = hostOf(url.trim());
  if (!host) return NO_STORE;
  let store = cache.get(host);
  if (!store) {
    const k = known(host);
    const site = siteOf(host);
    store = k
      ? { key: k.domains[0], name: k.name, domain: k.domains[0] }
      : { key: site, name: site, domain: site };
    cache.set(host, store);
  }
  return store;
};

/** The shop's own little icon, from its site */
export const storeIcon = (store: Store) =>
  store.domain
    ? `https://icons.duckduckgo.com/ip3/${encodeURIComponent(store.domain)}.ico`
    : '';

/**
 * Things grouped by shop: the shops with the most things first (ties by name), things
 * without a link last; each group's things kept in the order given
 */
export const byStore = <T extends { url: string }>(items: Array<T>) => {
  const groups = new Map<string, { store: Store; items: Array<T> }>();
  for (const item of items) {
    const store = storeOf(item.url);
    const group = groups.get(store.key) ?? { store, items: [] };
    group.items.push(item);
    groups.set(store.key, group);
  }
  return [...groups.values()].sort(
    (a, b) =>
      Number(!a.store.key) - Number(!b.store.key) ||
      b.items.length - a.items.length ||
      a.store.name.localeCompare(b.store.name),
  );
};

/**
 * Amazon's link that puts a product in the visitor's cart (they confirm on Amazon), for
 * a link to one of its products on any country's site: amazon.com/dp/<ASIN>,
 * /gp/product/<ASIN>. '' for anything else, a short a.co link included.
 */
export const amazonCartLink = (url: string) => {
  let u: URL;
  try {
    u = new URL(url.includes('://') ? url : `https://${url}`);
  } catch {
    return '';
  }
  const host = u.hostname.replace(/^(www|smile)\./, '');
  if (!/^amazon\.[a-z.]+$/.test(host)) return '';
  const asin =
    /\/(?:dp|gp\/product|gp\/aw\/d|exec\/obidos\/ASIN)\/([A-Z0-9]{10})(?:[/?]|$)/.exec(
      u.pathname,
    )?.[1];
  return asin
    ? `https://www.${host}/gp/aws/cart/add.html?ASIN.1=${asin}&Quantity.1=1`
    : '';
};
