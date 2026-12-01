-- Regional reference coordinates supplied by league staff.
-- Ashburn and Laval are specified regions; Chicago is an assumed central location.
-- These are city-level estimates, not verified data centre coordinates or measured ping.
update public.game_day_servers as s
set lat = v.lat, lon = v.lon
from (values
  ('NA - East', 39.0438::double precision, -77.4874::double precision),
  ('NA - North East', 45.6066::double precision, -73.7124::double precision),
  ('NA - Central', 41.8781::double precision, -87.6298::double precision)
) as v(name, lat, lon)
where s.name = v.name;
