-- UHL database, part 23: Season 9 moves to Wednesday, Thursday and Friday at 9:00, 9:30 and 10:00 PM ET, anticipated start January 27, 2027
alter table public.seasons alter column game_nights set default '{wed,thu,fri}';
alter table public.seasons alter column game_times set default '{21:00,21:30,22:00}';
update public.seasons set game_nights = '{wed,thu,fri}', game_times = '{21:00,21:30,22:00}', start_date = '2027-01-27' where id = 's9';
