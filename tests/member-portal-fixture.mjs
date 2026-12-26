import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { basename } from "node:path";
import { randomUUID as uuid } from "node:crypto";

const db = new PGlite();
const q = async (sql, args = []) => (await db.query(sql, args)).rows;
const first = async (...args) => (await q(...args))[0];
const [admin, member, second, visitor, area, cell] = Array.from(
  { length: 6 },
  () => uuid(),
);
const deny = (promise, code = "42501") =>
  assert.rejects(promise, (e) => e.code === code);
const sql = (f) =>
  readFileSync(f, "utf8").replace(
    "CREATE EXTENSION IF NOT EXISTS pgcrypto;",
    "",
  );
export async function fixture() {
  await db.exec(`
    create role anon;create role authenticated;create role service_role bypassrls;
    create schema auth;
    create table auth.users(id uuid primary key,phone text,email text,raw_app_meta_data jsonb default '{}');
    create table auth.sessions(id uuid primary key,user_id uuid references auth.users(id),created_at timestamptz default now());
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    create function auth.role() returns text language sql stable as $$select nullif(current_setting('request.jwt.claim.role',true),'')$$;
    grant usage on schema auth to anon,authenticated,service_role;
    grant execute on all functions in schema auth to anon,authenticated,service_role;`);
  const files = ["tests/fixtures", "supabase"]
    .flatMap((dir) =>
      readdirSync(dir)
        .filter((f) => /^\d{3}_.*\.sql$/.test(f) && Number(f.slice(0, 3)) <= 57)
        .map((f) => dir + "/" + f),
    )
    .sort((a, b) => basename(a).localeCompare(basename(b)));
  for (const file of files) {
    if (basename(file).startsWith("017_")) {
      await q(
        "insert into care_members(id,surname,other_names,status,phone,email) values($1,'Example','Ada','member','+2348015550101','ada@example.com'),($2,'Example','Sam','member','+2348015550102',null),($3,'Visitor','Ann','visitor','+2348015550103',null)",
        [member, second, visitor],
      );
      for (const u of [admin])
        await q("insert into auth.users(id) values($1)", [u]);
      await q(
        "insert into care_staff(user_id,display_name,role) values($1,'Test','administrator')",
        [admin],
      );
    }

    await db.exec(sql(file));
  }
  await db.exec(sql("supabase/057_member_portal.sql"));
  await db.exec(`create schema vault;
    create table vault.decrypted_secrets(name text,decrypted_secret text);
    insert into vault.decrypted_secrets values ('vbc_member_brevo_key','fictional-key'),('vbc_member_sms_sender','VBC'),('vbc_member_email_sender','care@example.com');`);
  await q("insert into hco_areas(id,name) values($1,'Test Area')", [area]);
  await q("insert into hco_cells(id,area_id,name) values($1,$2,'Test Cell')", [
    cell,
    area,
  ]);
  await q("insert into hco_member_cells(member_id,cell_id) values($1,$2)", [
    member,
    cell,
  ]);
  for (const role of ["authenticated", "anon"]) {
    await db.exec("set role " + role);
    await deny(q("select public.vbc_portal('login','{}')"));
    await deny(q("select public.vbc_portal_delivery(false)"));
    await deny(q("select * from care_private.portal_accounts"));
    await db.exec("reset role");
  }
  return { db, q, first, member, visitor, second };
}
