-- Picture search moved from Openverse (people's photos of things) to product photos. The
-- Openverse pictures were often of something else, so they come off, and the things they
-- were on are searched again for a product photo.
UPDATE wishlist_items SET image_url = '' WHERE image_url LIKE 'https://api.openverse.org/%';
DELETE FROM wishlist_image_searches WHERE provider = 'openverse';
