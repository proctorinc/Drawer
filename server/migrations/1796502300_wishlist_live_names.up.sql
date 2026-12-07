-- Names are never kept on a list, only linked: the app shows everyone's name as it is now.
-- Run this only once the deploy that shows live names has landed: before it, the app
-- shows these blanked titles and names as blank.

-- A list for a friend on here is linked to them (for_user), so it keeps no name for them
UPDATE wishlists SET for_name = '' WHERE for_user IS NOT NULL AND for_name != '';

-- A title that's only the suggested "<name>'s wishlist" goes blank, and the app names it
-- from who it's for as they are now. The name may be a username, a first name or a full
-- name: the friend it's for, or the maker of a list of their own. Any other title was
-- written by hand and stays.
UPDATE wishlists SET title = ''
WHERE EXISTS (
  SELECT 1 FROM users u
  WHERE u.id = CASE wishlists.kind WHEN 'me' THEN wishlists.created_by ELSE wishlists.for_user END
    AND lower(trim(wishlists.title)) IN (
      lower(u.username) || '''s wishlist',
      lower(u.username) || ''' wishlist',
      lower(trim(u.full_name)) || '''s wishlist',
      lower(trim(u.full_name)) || ''' wishlist',
      lower(substr(trim(u.full_name), 1, instr(trim(u.full_name) || ' ', ' ') - 1)) || '''s wishlist',
      lower(substr(trim(u.full_name), 1, instr(trim(u.full_name) || ' ', ' ') - 1)) || ''' wishlist'
    )
);
