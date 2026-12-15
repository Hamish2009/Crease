-- Premium monthly price: A$19.99 (15 Dec 2026). Only changes the row if the site has saved prices.
update public.site_content set value = '19.99'::jsonb, updated_at = now() where key = 'monthly_price';
select key, value from public.site_content where key in ('monthly_price', 'yearly_price', 'founding_price', 'club_price');
