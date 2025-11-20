-- Create products table
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  price numeric(12,2) not null check (price >= 0),
  barcode text,
  qrcode text,
  created_at timestamp with time zone not null default now()
);

-- Enable RLS
alter table public.products enable row level security;

-- Create storage bucket for barcodes if it doesn't exist
insert into storage.buckets (id, name)
values ('barcodes', 'barcodes')
on conflict do nothing;

-- Create policies to allow public access to all operations
create policy "Allow all operations for everyone"
on public.products for all
using (true)
with check (true);

-- Create storage policies to allow public access to barcodes
create policy "Allow public read access to barcodes"
on storage.objects for select
using ( bucket_id = 'barcodes' );

create policy "Allow public write access to barcodes"
on storage.objects for insert
with check ( bucket_id = 'barcodes' );

create policy "Allow public update access to barcodes"
on storage.objects for update
using ( bucket_id = 'barcodes' )
with check ( bucket_id = 'barcodes' );

create policy "Allow public delete access to barcodes"
on storage.objects for delete
using ( bucket_id = 'barcodes' );


