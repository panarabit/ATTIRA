import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';

const db = new PGlite({ extensions: { btree_gist } });
const a = '11111111-1111-4111-8111-111111111111';
const b = '22222222-2222-4222-8222-222222222222';
const operator = '33333333-3333-4333-8333-333333333333';
const variant = '44444444-4444-4444-8444-444444444444';
const request = '55555555-5555-4555-8555-555555555555';
const requestOther = '66666666-6666-4666-8666-666666666666';
const role = async (id) => {
  await db.exec('reset role; set role authenticated');
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id]);
};
const hold = (id) =>
  db.query('select public.attira_hold_rental($1,$2,(current_date+10),(current_date+11)) as id', [
    id,
    [variant],
  ]);
try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth to anon,authenticated;
  `);
  await db.exec(
    await readFile(new URL('../supabase/migrations/202611260001_core.sql', import.meta.url), 'utf8'),
  );
  await db.query('insert into auth.users(id) values($1),($2),($3)', [a, b, operator]);
  await db.query("insert into public.attira_staff(user_id,role) values($1,'quality')", [operator]);
  await db.query(
    `
    with product as (
      insert into public.attira_products(slug,name,category,collection)
      values ('vestido-prueba','Vestido de prueba','Mujer','Essential') returning id
    ), variant as (
      insert into public.attira_variants(id,product_id,sku,size,color,rent_price_minor)
      select $1,id,'TEST-M','M','Borgoña',180000 from product returning id
    )
    insert into public.attira_units (code,variant_id,mode,state,quality_approved)
    select 'TEST-M-RENT',id,'rent','Disponible',true from variant
  `,
    [variant],
  );
  await role(a);
  await db.query("insert into public.attira_profiles(id,display_name) values($1,'Cliente de prueba')", [
    a,
  ]);
  await db.query(
    'insert into public.attira_measurements(profile_id,measures) values($1,\'{"height":170}\')',
    [a],
  );
  const first = (await hold(request)).rows[0].id;
  assert.equal((await hold(request)).rows[0].id, first);
  assert.equal(
    Number(
      (await db.query('select subtotal_minor from public.attira_reservations where id=$1', [first]))
        .rows[0].subtotal_minor,
    ),
    180000,
  );
  await role(b);
  assert.equal((await db.query('select * from public.attira_reservations')).rows.length, 0);
  assert.equal((await db.query('select * from public.attira_measurements')).rows.length, 0);
  await assert.rejects(() => hold(requestOther), /Inventario no disponible/);
  await db.exec('reset role');
  await db.query(
    "update public.attira_reservations set expires_at=now()-interval '1 minute' where id=$1",
    [first],
  );
  await role(b);
  assert.notEqual((await hold(requestOther)).rows[0].id, first);
  await role(operator);
  assert.equal((await db.query('select * from public.attira_units')).rows.length, 1);
  assert.equal((await db.query('select * from public.attira_measurements')).rows.length, 0);
  await db.exec('reset role; set role anon');
  assert.equal((await db.query('select * from public.attira_products')).rows.length, 1);
  await assert.rejects(() => hold(requestOther), /permission denied/);
  console.log(
    'Migración aplicada. Comprobados RLS, precio, idempotencia, conflictos, expiración y permisos de catálogo.',
  );
} finally {
  await db.close();
}
